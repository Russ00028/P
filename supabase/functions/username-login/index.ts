import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/http.js";

Deno.serve(async request => {
    if (request.method === "OPTIONS") {
        return new Response("ok", { headers: corsHeaders });
    }
    if (request.method !== "POST") {
        return jsonResponse({ error: "Method not allowed." }, 405);
    }

    let body;
    try {
        body = await request.json();
    } catch {
        return jsonResponse({ error: "Invalid request." }, 400);
    }

    const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username) || !password || password.length > 128) {
        return jsonResponse({ error: "Invalid username or password." }, 401);
    }

    const projectUrl = Deno.env.get("SUPABASE_URL");
    const publicKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!projectUrl || !publicKey || !serviceKey) {
        console.error("Username login is missing required Supabase function environment variables.");
        return jsonResponse({ error: "Sign-in is temporarily unavailable." }, 500);
    }

    try {
        const adminClient = createClient(projectUrl, serviceKey, {
            auth: { autoRefreshToken: false, persistSession: false }
        });
        const { data: profile, error: profileError } = await adminClient
            .from("profiles")
            .select("email")
            .eq("username", username)
            .maybeSingle();
        if (profileError) throw profileError;

        const authClient = createClient(projectUrl, publicKey, {
            auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
        });
        const email = profile?.email || `${username}@invalid-login.invalid`;
        const { data, error } = await authClient.auth.signInWithPassword({ email, password });
        if (error || !data.session) {
            return jsonResponse({ error: "Invalid username or password." }, 401);
        }

        return jsonResponse({
            session: {
                access_token: data.session.access_token,
                refresh_token: data.session.refresh_token
            }
        });
    } catch (error) {
        console.error("Username login failed:", error);
        return jsonResponse({ error: "Sign-in is temporarily unavailable." }, 500);
    }
});
