import { NextResponse } from "next/server";
import { sessionAccount } from "@/lib/server/account-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request): NextResponse {
  const account = sessionAccount(request);
  if (!account) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  return NextResponse.json({ accountId: account.id }, { headers: { "Cache-Control": "no-store" } });
}
