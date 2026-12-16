import { NextResponse } from "next/server";

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
export const json = (corpo: object, status = 200) => NextResponse.json(corpo, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
export const opcoes = () => new Response(null, { status: 204, headers: CORS });
export const CODIGO_OK = /^BA-[A-Z0-9]{4,8}$/;
