import { Invalid } from "../../shared/validation";

type Task = "cleanup" | "exports" | "cron" | "drain" | "webhook-drain";

// Never pass the original exception, its name or its message to Worker logs.
export async function background(task: Task, run: () => Promise<unknown>) {
	try {
		await run();
		return true;
	} catch (error) {
		console.error({
			task,
			error: error instanceof Invalid ? "invalid" : "unexpected",
			failures: 1,
		});
		return false;
	}
}
