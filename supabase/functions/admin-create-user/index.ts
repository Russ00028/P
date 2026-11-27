import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/http.js";

function isValidDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isStrongPassword(value) {
    return value.length >= 8 && value.length <= 128 &&
        /[A-Z]/.test(value) && /[a-z]/.test(value) &&
        /\d/.test(value) && /[!@#$%^&*(),.?":{}|<>]/.test(value);
}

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

    const authHeader = request.headers.get("Authorization");
    const accessToken = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!accessToken) return jsonResponse({ error: "Sign in as an administrator." }, 401);

    const projectUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!projectUrl || !serviceKey) {
        console.error("Account creation is missing required Supabase function environment variables.");
        return jsonResponse({ error: "Account creation is temporarily unavailable." }, 500);
    }

    try {
        const adminClient = createClient(projectUrl, serviceKey, {
            auth: { autoRefreshToken: false, persistSession: false }
        });
        const { data: authData, error: authError } = await adminClient.auth.getUser(accessToken);
        if (authError || !authData.user) {
            return jsonResponse({ error: "Sign in as an administrator." }, 401);
        }

        const { data: actorProfile, error: actorError } = await adminClient
            .from("profiles")
            .select("role")
            .eq("id", authData.user.id)
            .maybeSingle();
        if (actorError) throw actorError;
        if (actorProfile?.role !== "admin") {
            return jsonResponse({ error: "Only an administrator can create accounts." }, 403);
        }

        const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
        const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
        const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
        const password = typeof body?.password === "string" ? body.password : "";
        const department = typeof body?.department === "string" ? body.department.trim() : "";
        const dateHired = typeof body?.dateHired === "string" ? body.dateHired : "";
        const role = body?.role;
        if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username) ||
            !fullName || fullName.length > 120 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
            !isStrongPassword(password) ||
            !department || department.length > 80 ||
            !isValidDate(dateHired) ||
            !["user", "approver", "manager", "admin"].includes(role)) {
            return jsonResponse({ error: "Check the employee details, role, and password requirements." }, 400);
        }

        const { data: created, error: createError } = await adminClient.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: {
                username,
                full_name: fullName,
                department,
                date_hired: dateHired
            }
        });
        if (createError || !created.user) {
            console.error("Supabase could not create the employee account:", createError);
            return jsonResponse({
                error: "Account could not be created. Check whether the email or username is already in use."
            }, 400);
        }

        const { data: profile, error: roleError } = await adminClient
            .from("profiles")
            .update({ role })
            .eq("id", created.user.id)
            .select("id")
            .maybeSingle();
        if (roleError || !profile) {
            console.error("The new account's role could not be assigned:", roleError);
            const { error: deleteError } = await adminClient.auth.admin.deleteUser(created.user.id);
            if (deleteError) console.error("Could not remove the incompletely provisioned account:", deleteError);
            return jsonResponse({ error: "Account setup failed. Check the Supabase function logs." }, 500);
        }

        return jsonResponse({
            success: true,
            message: "Account created. Share the username and temporary password with the employee securely."
        });
    } catch (error) {
        console.error("Admin account creation failed:", error);
        return jsonResponse({ error: "Account creation is temporarily unavailable." }, 500);
    }
});
