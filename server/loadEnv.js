// Imported first by server/index.js so .env values exist before other modules read process.env at import time.
import { config } from 'dotenv'

config()
config({ path: '.env.local', override: false })
