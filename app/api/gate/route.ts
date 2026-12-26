import { handleGateRequest } from "@/lib/gate/handler";
import { getServerUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleGateRequest(request, { getUser: getServerUser });
}
