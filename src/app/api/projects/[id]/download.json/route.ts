import { downloadHead } from "@/lib/download";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return downloadHead(req, id, "solidcraft");
}
