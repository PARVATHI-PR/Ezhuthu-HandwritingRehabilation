import dotenv from 'dotenv';

// Local-only values take precedence over .env, while shell-provided variables
// remain authoritative because dotenv does not overwrite process.env by default.
dotenv.config({ path: ['.env.local', '.env'] });
