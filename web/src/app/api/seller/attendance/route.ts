import { NextRequest, NextResponse } from "next/server";
import { apiClient } from "@/lib/api/client";
import { getValidAccessToken } from "@/lib/auth/get-access-token";

export async function GET(request: NextRequest) {
  try {
    const accessToken = await getValidAccessToken();
    if (!accessToken) {
      return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
    }

    const event = request.nextUrl.searchParams.get("event");
    const response = await apiClient.get("/events/attendance/", {
      params: event ? { event } : undefined,
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    return NextResponse.json(response.data);
  } catch (error: any) {
    const status = error.response?.status || 500;
    const message = error.response?.data?.error || error.response?.data?.message || error.message || "Failed to load attendance";
    return NextResponse.json({ message }, { status });
  }
}
