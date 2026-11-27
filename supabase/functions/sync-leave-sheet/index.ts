import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/http.js";

const APPROVAL_ROLES = ["admin", "manager", "approver"];

function getSheetConfiguration() {
    const url = Deno.env.get("GOOGLE_APPS_SCRIPT_URL");
    const secret = Deno.env.get("GOOGLE_APPS_SCRIPT_SECRET");
    if (!url || !secret) return { ok: false, error: "Google Sheets sync is not configured." };

    try {
        const endpoint = new URL(url);
        if (endpoint.protocol !== "https:" ||
            endpoint.hostname !== "script.google.com" ||
            !endpoint.pathname.includes("/macros/s/")) {
            return { ok: false, error: "Google Sheets sync URL is not a valid Apps Script web app URL." };
        }
        return { ok: true, endpoint, secret };
    } catch {
        return { ok: false, error: "Google Sheets sync URL is invalid." };
    }
}

async function writeRequestToSheet(endpoint, secret, sheetRequest) {
    try {
        const response = await fetch(endpoint.toString(), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                secret,
                action: "upsertLeaveRequest",
                request: sheetRequest
            })
        });
        const responseText = await response.text();
        let result;
        try {
            result = JSON.parse(responseText);
        } catch {
            console.error("Apps Script returned a non-JSON response:", response.status);
            return { success: false, error: "Google Apps Script returned an invalid response." };
        }
        if (!response.ok || result?.success !== true) {
            console.error("Apps Script could not sync a leave request:", response.status, result?.error);
            return {
                success: false,
                error: result?.error || "Google Sheets could not save the leave request."
            };
        }
        return { success: true, action: result.action };
    } catch (error) {
        console.error("Google Apps Script request failed:", error);
        return { success: false, error: "Google Sheets could not be reached." };
    }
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

    const requestId = typeof body?.requestId === "string" ? body.requestId.trim() : "";
    const operation = body?.operation || "upsert";
    if (!requestId || !["upsert", "delete"].includes(operation)) {
        return jsonResponse({ error: "Invalid sheet sync request." }, 400);
    }

    const authHeader = request.headers.get("Authorization");
    const accessToken = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!accessToken) return jsonResponse({ error: "Sign in before syncing a request." }, 401);

    const projectUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!projectUrl || !serviceKey) {
        console.error("Leave-request sync is missing required Supabase function environment variables.");
        return jsonResponse({ error: "Leave-request sync is temporarily unavailable." }, 500);
    }

    try {
        const adminClient = createClient(projectUrl, serviceKey, {
            auth: { autoRefreshToken: false, persistSession: false }
        });
        const { data: authData, error: authError } = await adminClient.auth.getUser(accessToken);
        if (authError || !authData.user) {
            return jsonResponse({ error: "Sign in before syncing a request." }, 401);
        }

        const { data: actor, error: actorError } = await adminClient
            .from("profiles")
            .select("role")
            .eq("id", authData.user.id)
            .maybeSingle();
        if (actorError) throw actorError;
        if (!actor) return jsonResponse({ error: "Employee profile not found." }, 403);

        const { data: requestRow, error: requestError } = await adminClient
            .from("leave_requests")
            .select("*")
            .eq("request_id", requestId)
            .maybeSingle();
        if (requestError) throw requestError;
        if (!requestRow) return jsonResponse({ error: "Leave request not found." }, 404);

        const isOwner = requestRow.user_id === authData.user.id;
        if (operation === "delete") {
            const canDelete = (isOwner && requestRow.status === "pending") ||
                ["admin", "manager"].includes(actor.role);
            if (!canDelete) return jsonResponse({ error: "You cannot delete this request." }, 403);
        } else if (!isOwner && !APPROVAL_ROLES.includes(actor.role)) {
            return jsonResponse({ error: "You cannot sync this request." }, 403);
        }

        let processedBy = "";
        if (requestRow.processed_by) {
            const { data: processor, error: processorError } = await adminClient
                .from("profiles")
                .select("username")
                .eq("id", requestRow.processed_by)
                .maybeSingle();
            if (processorError) throw processorError;
            processedBy = processor?.username || "";
        }

        const sheetRequest = {
            request_id: requestRow.request_id,
            username: requestRow.username,
            full_name: requestRow.full_name,
            department: requestRow.department,
            leave_type: requestRow.leave_type,
            start_date: requestRow.start_date,
            end_date: requestRow.end_date,
            days: requestRow.days,
            reason: requestRow.reason,
            request_date: requestRow.request_date,
            status: operation === "delete" ? "deleted" : requestRow.status,
            is_retroactive: requestRow.is_retroactive,
            processed_at: requestRow.processed_at || "",
            processed_by: processedBy,
            created_at: requestRow.created_at,
            updated_at: operation === "delete" ? new Date().toISOString() : requestRow.updated_at
        };
        const sheetConfig = getSheetConfiguration();

        if (operation === "delete") {
            const { data: deleted, error: deleteError } = await adminClient
                .from("leave_requests")
                .delete()
                .eq("id", requestRow.id)
                .select("id")
                .maybeSingle();
            if (deleteError) throw deleteError;
            if (!deleted) return jsonResponse({ error: "Request could not be deleted." }, 409);

            if (!sheetConfig.ok) {
                return jsonResponse({
                    success: true,
                    sheetSynced: false,
                    sheetSyncError: sheetConfig.error
                });
            }
        } else if (!sheetConfig.ok) {
            return jsonResponse({ error: sheetConfig.error }, 503);
        }

        const sheetResult = await writeRequestToSheet(
            sheetConfig.endpoint,
            sheetConfig.secret,
            sheetRequest
        );
        if (!sheetResult.success) {
            if (operation === "delete") {
                return jsonResponse({
                    success: true,
                    sheetSynced: false,
                    sheetSyncError: sheetResult.error
                });
            }
            return jsonResponse({ error: sheetResult.error }, 502);
        }

        return jsonResponse({
            success: true,
            sheetSynced: true,
            action: sheetResult.action
        });
    } catch (error) {
        console.error("Leave request sheet sync failed:", error);
        return jsonResponse({ error: "Leave request sync failed." }, 500);
    }
});
