import { downloadHandler } from '../lib/handlers.js'
import { parts } from '../lib/parts.js'

export const POST = downloadHandler(parts)
