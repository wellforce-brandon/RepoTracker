import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PendingRestartInfo } from "@/hooks/useUpdater";
import { UpdateRestartModal } from "./UpdateRestartModal";

function makePending(overrides: Partial<PendingRestartInfo> = {}): PendingRestartInfo {
	return {
		id: "local:1.19.2",
		version: "1.19.2",
		previousVersion: "1.19.1",
		source: "auto",
		mode: "local",
		countdownSecs: 10,
		...overrides,
	};
}

describe("UpdateRestartModal", () => {
	it("renders empty markup when closed or without a pending restart", () => {
		expect(
			renderToStaticMarkup(
				<UpdateRestartModal
					open={false}
					pendingRestart={makePending()}
					secondsLeft={10}
					isInstalling={false}
					onRestartNow={() => {}}
					onDelay={() => {}}
					onPostpone={() => {}}
				/>,
			),
		).toBe("");

		expect(
			renderToStaticMarkup(
				<UpdateRestartModal
					open={true}
					pendingRestart={null}
					secondsLeft={10}
					isInstalling={false}
					onRestartNow={() => {}}
					onDelay={() => {}}
					onPostpone={() => {}}
				/>,
			),
		).toBe("");
	});

	it("renders countdown, version transition, source label, and action buttons", () => {
		const html = renderToStaticMarkup(
			<UpdateRestartModal
				open={true}
				pendingRestart={makePending({ releaseNotes: "Bug fixes and polish." })}
				secondsLeft={10}
				isInstalling={false}
				onRestartNow={() => {}}
				onDelay={() => {}}
				onPostpone={() => {}}
			/>,
		);

		expect(html).toContain("Restart to Finish Update");
		expect(html).toContain("v1.19.1 to v1.19.2");
		expect(html).toContain("Enforce Auto-Update");
		expect(html).toContain("RepoTracker will restart automatically in 10s.");
		expect(html).toContain("Later");
		expect(html).toContain("Delay 5m");
		expect(html).toContain("Delay 15m");
		expect(html).toContain("Restart Now");
		expect(html).toContain("Bug fixes and polish.");
	});

	it("renders remote source label when triggered by a remote job", () => {
		const html = renderToStaticMarkup(
			<UpdateRestartModal
				open={true}
				pendingRestart={makePending({
					id: "remote:1.19.2:1",
					source: "remote",
					mode: "remote",
					jobId: "job-123",
				})}
				secondsLeft={3}
				isInstalling={false}
				onRestartNow={() => {}}
				onDelay={() => {}}
				onPostpone={() => {}}
			/>,
		);

		expect(html).toContain("Remote update request");
		expect(html).toContain("RepoTracker will restart automatically in 3s.");
	});

	it("disables actions and shows installing copy while installing", () => {
		const html = renderToStaticMarkup(
			<UpdateRestartModal
				open={true}
				pendingRestart={makePending()}
				secondsLeft={0}
				isInstalling={true}
				onRestartNow={() => {}}
				onDelay={() => {}}
				onPostpone={() => {}}
			/>,
		);

		expect(html).toContain("Installing update and restarting RepoTracker...");
		expect(html).toContain("Installing...");
		expect(html).toContain("disabled");
		expect(html).not.toContain('aria-label="Close"');
	});
});
