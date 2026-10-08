import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim();

  if (!query) {
    return NextResponse.json(
      { error: "Medicine search query is required." },
      { status: 400 }
    );
  }

  try {
    const url = `https://drugdb.in/search?q=${encodeURIComponent(
      query
    )}&detail=full`;

    const response = await fetch(url, {
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: "Medicine information service is unavailable." },
        { status: 502 }
      );
    }

    const data = await response.json();

    return NextResponse.json(data);
  } catch {
    return NextResponse.json(
      { error: "Unable to connect to the medicine information service." },
      { status: 502 }
    );
  }
}