import { NextResponse } from "next/server";

import {
  DirectoryAccessDeniedError,
  DirectoryNotFoundError,
  listDirectories,
} from "@/lib/local-store/fs-browse";
import { browseDirectorySchema } from "@/lib/validations/fs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = browseDirectorySchema.safeParse({
    path: searchParams.get("path") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const listing = await listDirectories(parsed.data.path);
    return NextResponse.json(listing);
  } catch (error) {
    if (error instanceof DirectoryNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof DirectoryAccessDeniedError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    const message = error instanceof Error ? error.message : "폴더를 읽지 못했습니다.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
