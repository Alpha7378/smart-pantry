// Entry point for the Supabase Edge Function. Logic lives in handler.ts so it can be tested.
import { handler } from "./handler.ts";
Deno.serve(handler);
