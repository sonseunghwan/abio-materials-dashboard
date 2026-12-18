// Supabase Edge Function: admin-users
// 대시보드 "계정 관리" 화면에서 호출합니다. 호출자가 관리자인지 서버에서 확인한 뒤
// service role 권한으로 계정 생성 / 권한 변경 / 비밀번호 재설정 / 삭제를 처리합니다.
// 배포: supabase functions deploy admin-users
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST만 허용됩니다" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // 호출자 확인
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "로그인이 필요합니다" }, 401);
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData?.user) return json({ error: "세션이 만료되었습니다. 다시 로그인해주세요" }, 401);
  const caller = userData.user;
  const { data: callerProfile } = await admin.from("profiles").select("is_admin").eq("id", caller.id).single();
  if (!callerProfile?.is_admin) return json({ error: "관리자만 사용할 수 있습니다" }, 403);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "잘못된 요청입니다" }, 400); }
  const { action } = body || {};

  try {
    if (action === "create") {
      const { email, password, is_admin } = body;
      if (!email || !password || String(password).length < 8) return json({ error: "이메일과 8자 이상 비밀번호가 필요합니다" }, 400);
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) return json({ error: error.message }, 400);
      const id = data.user!.id;
      await admin.from("profiles").upsert({ id, email, is_admin: !!is_admin }, { onConflict: "id" });
      return json({ id });
    }

    const targetId = body.target_id;
    if (!targetId) return json({ error: "대상 계정이 지정되지 않았습니다" }, 400);

    if (action === "set_admin") {
      if (targetId === caller.id) return json({ error: "본인 권한은 변경할 수 없습니다" }, 400);
      const { error } = await admin.from("profiles").update({ is_admin: !!body.is_admin }).eq("id", targetId);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    if (action === "reset_password") {
      if (!body.password || String(body.password).length < 8) return json({ error: "8자 이상 비밀번호가 필요합니다" }, 400);
      const { error } = await admin.auth.admin.updateUserById(targetId, { password: body.password });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    if (action === "delete") {
      if (targetId === caller.id) return json({ error: "본인 계정은 삭제할 수 없습니다" }, 400);
      const { error } = await admin.auth.admin.deleteUser(targetId);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    return json({ error: "알 수 없는 작업입니다" }, 400);
  } catch (e) {
    return json({ error: (e as Error).message || "서버 오류" }, 500);
  }
});
