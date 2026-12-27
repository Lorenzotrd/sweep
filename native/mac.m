// The few things that only macOS can tell or do: memory per process, and quitting an app politely.
#import <AppKit/AppKit.h>
#import <CoreWLAN/CoreWLAN.h>
#import <IOKit/IOKitLib.h>
#import <IOKit/ps/IOPSKeys.h>
#import <IOKit/ps/IOPowerSources.h>
#include <dlfcn.h>
#include <libproc.h>
#include <mach/mach.h>
#include <mach/mach_time.h>
#include <net/if.h>
#include <net/if_types.h>
#include <net/if_var.h>
#include <net/route.h>
#include <stdint.h>
#include <sys/mount.h>
#include <sys/socket.h>
#include <sys/sysctl.h>

// Which app started a process, as Activity Monitor groups them. The symbol is not in a public
// header, so a macOS without it falls back to the process itself.
typedef pid_t (*owner_fn)(pid_t);

static pid_t owner_of(pid_t pid) {
    static owner_fn find;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ find = (owner_fn)dlsym(RTLD_DEFAULT, "responsibility_get_pid_responsible_for_pid"); });
    pid_t owner = find ? find(pid) : pid;
    return owner > 0 ? owner : pid;
}

// Tabs and line ends separate the fields, so a name cannot contain them.
static NSString *field(NSString *text) {
    NSArray *parts = [text ?: @"" componentsSeparatedByCharactersInSet:NSCharacterSet.controlCharacterSet];
    return [parts componentsJoinedByString:@" "];
}

// Some apps put an invisible direction mark in front of their name, which leaves a gap in a list.
static NSString *name_of(NSRunningApplication *app) {
    NSString *name = [app.localizedName stringByReplacingOccurrencesOfString:@"\u200e" withString:@""];
    return [field(name) stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
}

static NSString *program_of(pid_t pid) {
    char path[PROC_PIDPATHINFO_MAXSIZE];
    int size = proc_pidpath(pid, path, sizeof path);
    return size > 0 ? [[NSString alloc] initWithBytes:path length:(NSUInteger)size encoding:NSUTF8StringEncoding] : nil;
}

static uint64_t number(const char *name) {
    uint64_t value = 0;
    size_t size = sizeof value;
    return sysctlbyname(name, &value, &size, NULL, 0) == 0 ? value : 0;
}

static void add_system(NSMutableString *out) {
    vm_statistics64_data_t vm = {0};
    mach_msg_type_number_t count = HOST_VM_INFO64_COUNT;
    uint64_t used = 0;
    if (host_statistics64(mach_host_self(), HOST_VM_INFO64, (host_info64_t)&vm, &count) == KERN_SUCCESS) {
        // The same sum as "Memory Used" in Activity Monitor: apps, wired and compressed.
        uint64_t apps = vm.internal_page_count > vm.purgeable_count ? vm.internal_page_count - vm.purgeable_count : 0;
        used = (apps + vm.wire_count + vm.compressor_page_count) * vm_kernel_page_size;
    }
    struct xsw_usage swap = {0};
    size_t size = sizeof swap;
    sysctlbyname("vm.swapusage", &swap, &size, NULL, 0);
    [out appendFormat:@"M\t%llu\t%llu\t%llu\t%llu\n", number("hw.memsize"), used, swap.xsu_used,
                      number("kern.memorystatus_vm_pressure_level")];
    struct statfs disk;
    if (statfs("/System/Volumes/Data", &disk) == 0) {
        [out appendFormat:@"D\t%llu\t%llu\n", disk.f_blocks * disk.f_bsize, disk.f_bavail * disk.f_bsize];
    }
}

// The time a process has spent on the processor, in nanoseconds.
static uint64_t busy_ns(const struct rusage_info_v4 *use) {
    static mach_timebase_info_data_t base;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ mach_timebase_info(&base); });
    return (use->ri_user_time + use->ri_system_time) / base.denom * base.numer;
}

static void add_processes(NSMutableString *out) {
    int room = proc_listpids(PROC_UID_ONLY, getuid(), NULL, 0);
    if (room <= 0) return;
    NSMutableData *pids = [NSMutableData dataWithLength:(NSUInteger)room * 2];
    int got = proc_listpids(PROC_UID_ONLY, getuid(), pids.mutableBytes, (int)pids.length);
    const pid_t *list = pids.bytes;
    for (int i = 0; i < got / (int)sizeof(pid_t); i++) {
        struct rusage_info_v4 use = {0};
        if (list[i] <= 0 || proc_pid_rusage(list[i], RUSAGE_INFO_V4, (rusage_info_t *)&use) != 0) continue;
        NSString *program = program_of(owner_of(list[i]));
        if (![program containsString:@".app/"]) program = program_of(list[i]);
        [out appendFormat:@"P\t%d\t%llu\t%llu\t%@\n", list[i], use.ri_phys_footprint, busy_ns(&use), field(program)];
    }
}

static BOOL quittable(NSRunningApplication *app) {
    return app.processIdentifier != getpid() && app.activationPolicy != NSApplicationActivationPolicyProhibited &&
           ![app.bundleURL.path hasPrefix:@"/System/Library/"];
}

static void add_apps(NSMutableString *out) {
    for (NSRunningApplication *app in NSWorkspace.sharedWorkspace.runningApplications) {
        if (!app.bundleURL.path) continue;
        [out appendFormat:@"A\t%d\t%d\t%@\t%@\n", app.processIdentifier, quittable(app), field(app.bundleURL.path),
                          name_of(app)];
    }
}

// Copies the text and returns its length, or 0 when it does not fit.
static uint64_t give(NSString *text, uint8_t *out, uint64_t capacity) {
    NSData *bytes = [text dataUsingEncoding:NSUTF8StringEncoding];
    if (!out || bytes.length > capacity) return 0;
    memcpy(out, bytes.bytes, bytes.length);
    return bytes.length;
}

uint64_t propre_snapshot(uint8_t *out, uint64_t capacity) {
    @autoreleasepool {
        NSMutableString *text = [NSMutableString string];
        add_system(text);
        add_processes(text);
        add_apps(text);
        return give(text, out, capacity);
    }
}

// The network's name is left out on purpose: macOS asks for the location permission to tell it.
uint64_t propre_wifi(uint8_t *out, uint64_t capacity) {
    @autoreleasepool {
        CWInterface *wifi = CWWiFiClient.sharedWiFiClient.interface;
        if (!wifi) return 0;
        NSString *text = [NSString stringWithFormat:@"W\t%d\t%@\t%ld\t%ld\t%.0f\t%ld\n", wifi.powerOn, field(wifi.interfaceName),
                          (long)wifi.rssiValue, (long)wifi.noiseMeasurement, wifi.transmitRate, (long)wifi.wlanChannel.channelBand];
        return give(text, out, capacity);
    }
}

// Ticks of all cores since the Mac started: those at work, and all of them.
static void add_processor(NSMutableString *out) {
    host_cpu_load_info_data_t load = {0};
    mach_msg_type_number_t count = HOST_CPU_LOAD_INFO_COUNT;
    if (host_statistics64(mach_host_self(), HOST_CPU_LOAD_INFO, (host_info64_t)&load, &count) != KERN_SUCCESS) return;
    uint64_t busy = (uint64_t)load.cpu_ticks[CPU_STATE_USER] + load.cpu_ticks[CPU_STATE_SYSTEM] + load.cpu_ticks[CPU_STATE_NICE];
    [out appendFormat:@"C\t%llu\t%llu\t%ld\n", busy, busy + load.cpu_ticks[CPU_STATE_IDLE], (long)NSProcessInfo.processInfo.processorCount];
}

// Bytes through the Wi-Fi and the cables. Tunnels are left out: what they carry is already counted there.
static void add_network(NSMutableString *out) {
    int name[] = {CTL_NET, PF_ROUTE, 0, 0, NET_RT_IFLIST2, 0};
    size_t size = 0;
    if (sysctl(name, 6, NULL, &size, NULL, 0) != 0) return;
    NSMutableData *data = [NSMutableData dataWithLength:size * 2];
    size = data.length;
    if (sysctl(name, 6, data.mutableBytes, &size, NULL, 0) != 0) return;
    uint64_t in = 0, away = 0;
    const char *bytes = data.bytes;
    for (size_t at = 0; at + sizeof(struct if_msghdr) <= size;) {
        const struct if_msghdr *head = (const void *)(bytes + at);
        if (head->ifm_msglen == 0) break;
        if (head->ifm_type == RTM_IFINFO2 && at + sizeof(struct if_msghdr2) <= size) {
            const struct if_msghdr2 *line = (const void *)head;
            char label[IFNAMSIZ] = {0};
            if (line->ifm_data.ifi_type == IFT_ETHER && if_indextoname(line->ifm_index, label) && strncmp(label, "en", 2) == 0) {
                in += line->ifm_data.ifi_ibytes;
                away += line->ifm_data.ifi_obytes;
            }
        }
        at += head->ifm_msglen;
    }
    [out appendFormat:@"N\t%llu\t%llu\n", in, away];
}

static long battery_number(CFStringRef key) {
    io_service_t battery = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("AppleSmartBattery"));
    if (!battery) return 0;
    id value = CFBridgingRelease(IORegistryEntryCreateCFProperty(battery, key, NULL, 0));
    IOObjectRelease(battery);
    return [value isKindOfClass:NSNumber.class] ? [value longValue] : 0;
}

// Nothing is written on a Mac without a battery.
static void add_battery(NSMutableString *out) {
    id info = CFBridgingRelease(IOPSCopyPowerSourcesInfo());
    if (!info) return;
    NSArray *sources = CFBridgingRelease(IOPSCopyPowerSourcesList((__bridge CFTypeRef)info));
    for (id source in sources) {
        NSDictionary *about = (__bridge NSDictionary *)IOPSGetPowerSourceDescription((__bridge CFTypeRef)info, (__bridge CFTypeRef)source);
        if (![about[@kIOPSTypeKey] isEqual:@kIOPSInternalBatteryType]) continue;
        BOOL plugged = [about[@kIOPSPowerSourceStateKey] isEqual:@kIOPSACPowerValue];
        [out appendFormat:@"B\t%ld\t%d\t%d\t%ld\t%ld\n", [about[@kIOPSCurrentCapacityKey] longValue], [about[@kIOPSIsChargingKey] boolValue],
                          plugged, battery_number(CFSTR("CycleCount")), battery_number(CFSTR("DesignCycleCount9C"))];
        return;
    }
}

uint64_t propre_live(uint8_t *out, uint64_t capacity) {
    @autoreleasepool {
        NSMutableString *text = [NSMutableString string];
        add_processor(text);
        add_network(text);
        add_battery(text);
        return give(text, out, capacity);
    }
}

// The program of every process. A helper that stays behind keeps its app in use, with or without a window.
static NSArray<NSString *> *programs(void) {
    NSMutableArray *found = [NSMutableArray array];
    int room = proc_listallpids(NULL, 0);
    if (room <= 0) return found;
    NSMutableData *pids = [NSMutableData dataWithLength:(NSUInteger)room * 2 * sizeof(pid_t)];
    int got = proc_listallpids(pids.mutableBytes, (int)pids.length);
    const pid_t *list = pids.bytes;
    for (int i = 0; i < got; i++) {
        NSString *program = list[i] > 0 ? program_of(list[i]) : nil;
        if (program) [found addObject:program];
    }
    return found;
}

static BOOL is_running(NSString *app, NSArray<NSString *> *programs) {
    NSString *inside = [app stringByAppendingString:@"/"];
    for (NSString *program in programs) {
        if ([program hasPrefix:inside]) return YES;
    }
    return NO;
}

// Whole days since macOS last saw the app open, or -1 without a date.
static long idle_days(NSURL *app) {
    MDItemRef item = MDItemCreateWithURL(NULL, (__bridge CFURLRef)app);
    if (!item) return -1;
    NSDate *used = CFBridgingRelease(MDItemCopyAttribute(item, kMDItemLastUsedDate));
    CFRelease(item);
    if (![used isKindOfClass:NSDate.class]) return -1;
    return used.timeIntervalSinceNow > 0 ? 0 : (long)(-used.timeIntervalSinceNow / 86400);
}

uint64_t propre_installed(uint8_t *out, uint64_t capacity) {
    @autoreleasepool {
        NSMutableString *text = [NSMutableString string];
        NSFileManager *files = NSFileManager.defaultManager;
        NSArray *running = programs();
        for (NSString *folder in @[ @"/Applications", [NSHomeDirectory() stringByAppendingPathComponent:@"Applications"] ]) {
            for (NSString *name in [files contentsOfDirectoryAtPath:folder error:nil]) {
                if (![name.pathExtension isEqualToString:@"app"]) continue;
                NSString *path = [folder stringByAppendingPathComponent:name];
                NSString *id = [NSBundle bundleWithPath:path].bundleIdentifier;
                [text appendFormat:@"I\t%ld\t%d\t%@\t%@\t%@\n", idle_days([NSURL fileURLWithPath:path]), is_running(path, running), field(id),
                                   field(path), field(name.stringByDeletingPathExtension)];
            }
        }
        return give(text, out, capacity);
    }
}

// The first language that the user chose, such as "fr-FR".
uint64_t propre_language(uint8_t *out, uint64_t capacity) {
    @autoreleasepool { return give(NSLocale.preferredLanguages.firstObject ?: @"", out, capacity); }
}

// Asks the app at `path` to quit, as Command-Q does: it can still ask to save, or refuse.
// 1 when the request was sent, 0 when the app is not running or must not be quit.
uint32_t propre_quit(const uint8_t *path, uint64_t length) {
    @autoreleasepool {
        NSString *wanted = [[NSString alloc] initWithBytes:path length:length encoding:NSUTF8StringEncoding];
        uint32_t sent = 0;
        for (NSRunningApplication *app in NSWorkspace.sharedWorkspace.runningApplications) {
            if (wanted && [app.bundleURL.path isEqualToString:wanted] && quittable(app) && [app terminate]) sent = 1;
        }
        return sent;
    }
}

// The icon at the top of the screen. Everything below runs on the main thread.
enum { BAR_CLICKED = 1, BAR_OPEN = 2, BAR_QUIT = 4, BAR_OUTSIDE = 8 };
static const CGFloat BAR_GAP = 6, BAR_MARGIN = 8;
// macOS places a new icon within about 0.1 s. Past this, the bar has no room for it.
static const NSTimeInterval BAR_PATIENCE = 1;
// Leaving the Dock hides every window for a moment. A panel shown sooner than this would blink.
static const NSTimeInterval BAR_SETTLE = 0.3;

@interface PropreBar : NSObject
@property(strong) NSStatusItem *item;
@property uint32_t events;
@property NSTimeInterval born;
@property(copy) NSString *open, *leave;
@end

@implementation PropreBar
- (void)pressed:(id)sender {
    NSEvent *event = NSApp.currentEvent;
    if (event.type == NSEventTypeRightMouseDown || (event.modifierFlags & NSEventModifierFlagControl)) [self showMenu];
    else self.events |= BAR_CLICKED;
}
- (void)showMenu {
    NSMenu *menu = [NSMenu new];
    [menu addItemWithTitle:self.open action:@selector(openPanel:) keyEquivalent:@""].target = self;
    [menu addItemWithTitle:self.leave action:@selector(leave:) keyEquivalent:@""].target = self;
    NSView *button = self.item.button;
    [menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, NSHeight(button.bounds) + BAR_GAP) inView:button];
}
- (void)openPanel:(id)sender { self.events |= BAR_OPEN; }
- (void)leave:(id)sender { self.events |= BAR_QUIT; }
// The app was opened again from the Finder or Spotlight while it already runs.
- (void)reopened:(NSAppleEventDescriptor *)event reply:(NSAppleEventDescriptor *)reply { self.events |= BAR_OPEN; }
@end

static PropreBar *bar;

// A star with four points, a little plump so that it holds in a few pixels.
static void star(NSPoint at, CGFloat reach) {
    NSBezierPath *path = [NSBezierPath bezierPath];
    [path moveToPoint:NSMakePoint(at.x, at.y + reach)];
    CGFloat waist = reach * 0.26;
    for (int i = 1; i <= 4; i++) {
        double from = M_PI_2 * (2 - i), to = M_PI_2 * (1 - i);
        [path curveToPoint:NSMakePoint(at.x + reach * cos(to), at.y + reach * sin(to))
             controlPoint1:NSMakePoint(at.x + waist * cos(from), at.y + waist * sin(from))
             controlPoint2:NSMakePoint(at.x + waist * cos(to), at.y + waist * sin(to))];
    }
    [path closePath];
    [path fill];
}

// The magic broom of the app, for the top of the screen. macOS has none among its symbols, and recolours this one itself.
// `broom.blood` draws the detailed one.
static NSImage *broom_image(void) {
    NSImage *image = [NSImage imageWithSize:NSMakeSize(18, 18) flipped:NO drawingHandler:^BOOL(NSRect room) {
        (void)room;
        [NSColor.blackColor set];
        NSBezierPath *handle = [NSBezierPath bezierPath];
        handle.lineWidth = 1.7;
        handle.lineCapStyle = NSLineCapStyleRound;
        [handle moveToPoint:NSMakePoint(16.2, 16.2)];
        [handle lineToPoint:NSMakePoint(9.4, 9.4)];
        [handle stroke];
        NSBezierPath *brush = [NSBezierPath bezierPath];
        [brush moveToPoint:NSMakePoint(7.7, 11.5)];
        [brush curveToPoint:NSMakePoint(1.2, 7.4) controlPoint1:NSMakePoint(5.4, 11.3) controlPoint2:NSMakePoint(3.0, 9.6)];
        [brush lineToPoint:NSMakePoint(7.4, 1.2)];
        [brush curveToPoint:NSMakePoint(11.5, 7.7) controlPoint1:NSMakePoint(9.6, 3.0) controlPoint2:NSMakePoint(11.3, 5.4)];
        [brush closePath];
        brush.lineJoinStyle = NSLineJoinStyleRound;
        brush.lineWidth = 1;
        [brush fill];
        [brush stroke];
        // Two gaps in the brush, so that it reads as straw.
        NSGraphicsContext.currentContext.compositingOperation = NSCompositingOperationClear;
        NSBezierPath *gaps = [NSBezierPath bezierPath];
        gaps.lineWidth = 0.9;
        [gaps moveToPoint:NSMakePoint(2.4, 4.6)];
        [gaps lineToPoint:NSMakePoint(6.2, 8.0)];
        [gaps moveToPoint:NSMakePoint(4.6, 2.4)];
        [gaps lineToPoint:NSMakePoint(8.0, 6.2)];
        [gaps stroke];
        NSGraphicsContext.currentContext.compositingOperation = NSCompositingOperationSourceOver;
        star(NSMakePoint(4.9, 14.6), 3.2);
        star(NSMakePoint(14.9, 4.2), 2.6);
        return YES;
    }];
    image.template = YES;
    image.accessibilityDescription = @"Sweep";
    return image;
}

static NSString *words(const uint8_t *text, uint64_t length) {
    return [[NSString alloc] initWithBytes:text length:length encoding:NSUTF8StringEncoding] ?: @"Sweep";
}

// Puts the icon in the bar with the two lines of its menu, and cuts the panel to round corners of this radius.
void propre_bar_open(float corner, const uint8_t *open, uint64_t open_length, const uint8_t *leave, uint64_t leave_length) {
    if (bar) return;
    bar = [PropreBar new];
    bar.born = NSProcessInfo.processInfo.systemUptime;
    bar.open = words(open, open_length);
    bar.leave = words(leave, leave_length);
    bar.item = [NSStatusBar.systemStatusBar statusItemWithLength:NSSquareStatusItemLength];
    NSStatusBarButton *button = bar.item.button;
    button.image = broom_image();
    button.toolTip = @"Sweep";
    button.target = bar;
    button.action = @selector(pressed:);
    [button sendActionOn:NSEventMaskLeftMouseDown | NSEventMaskRightMouseDown];
    // Clicks that go to other apps. macOS asks no permission for the mouse, only for the keyboard.
    [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskLeftMouseDown | NSEventMaskRightMouseDown
                                           handler:^(NSEvent *event) { (void)event; bar.events |= BAR_OUTSIDE; }];
    for (NSWindow *window in NSApp.windows) {
        if (![window isKindOfClass:NSPanel.class]) continue;
        // Like a menu, the panel comes and goes at once.
        window.animationBehavior = NSWindowAnimationBehaviorNone;
        // The UI library paints an opaque square behind the panel, so the window itself has to be cut.
        // The thin light edge sets it apart from a dark window behind.
        CALayer *layer = window.contentView.layer;
        layer.cornerRadius = corner;
        layer.cornerCurve = kCACornerCurveContinuous;
        layer.masksToBounds = YES;
        layer.borderWidth = 1;
        layer.borderColor = [NSColor colorWithWhite:1 alpha:0.14].CGColor;
        [window invalidateShadow];
    }
    [NSAppleEventManager.sharedAppleEventManager setEventHandler:bar andSelector:@selector(reopened:reply:)
                                                   forEventClass:kCoreEventClass andEventID:kAEReopenApplication];
}

// What was asked since the last call, as a sum of BAR_ values.
uint32_t propre_bar_events(void) {
    uint32_t events = bar.events;
    bar.events = 0;
    return events;
}

// Where a panel of this size hangs under the icon, kept inside the icon's screen.
// 0 while macOS has not placed the icon yet: until then its window has no height, or is on no screen.
// An icon that finds no room in the bar never gets one, so the panel then opens in the right corner.
uint32_t propre_bar_place(float width, float height, float *xy, uint64_t count) {
    NSWindow *window = bar.item.button.window;
    BOOL placed = window.screen && NSHeight(window.frame) >= 1;
    NSTimeInterval age = NSProcessInfo.processInfo.systemUptime - bar.born;
    NSScreen *screen = (placed ? window.screen : nil) ?: NSScreen.mainScreen;
    if (!bar || !screen || !xy || count < 2 || age < BAR_SETTLE || !(placed || age > BAR_PATIENCE)) return 0;
    NSRect room = screen.visibleFrame;
    CGFloat x = placed ? NSMidX(window.frame) - width / 2 : NSMaxX(room);
    x = MIN(x, NSMaxX(room) - width - BAR_MARGIN);
    xy[0] = (float)MAX(x, NSMinX(room) + BAR_MARGIN);
    xy[1] = (float)(NSMaxY(room) - height - BAR_GAP);
    return 1;
}
