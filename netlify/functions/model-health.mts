import { runModelHealthCheck } from "../../lib/model-health";

// Daily at 12:00 UTC (7 AM ET). Emails Tami only when a model fails.
export const config = { schedule: "0 12 * * *" };

export default async function modelHealth() {
  const result = await runModelHealthCheck(process.env);
  console.log(JSON.stringify({ event: "model_health", ...result }));
  return new Response(null, { status: 204 });
}
