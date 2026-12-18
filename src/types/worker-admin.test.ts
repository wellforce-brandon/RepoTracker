import { describe, expect, it } from "vitest";
import {
	isMcpTokenCreated,
	isMcpTokensListResponse,
	isPairingCodeCreated,
	isPairingCodesResponse,
	isRemoveMachineResponse,
	isRevokeMachineResponse,
	isRevokeMcpTokenResponse,
	isRevokePairingResponse,
	isUpdateMachineResponse,
} from "./worker-admin";

describe("worker-admin runtime type guards", () => {
	it("validates pairing code created and list responses", () => {
		const created = {
			code_id: "pair_1234abcd",
			code: "RT-ABCD-EFGH-JKLM",
			code_hint: "RT-AB**",
			suggested_machine_id: "laptop",
			suggested_display_name: "Laptop",
			created_at: 1797610000,
			expires_at: 1797613600,
			expires_in_secs: 3600,
		};
		expect(isPairingCodeCreated(created)).toBe(true);
		expect(isPairingCodeCreated({ ...created, expires_in_secs: "bad" })).toBe(false);

		const list = {
			pairing_codes: [
				{
					code_id: "pair_1234abcd",
					code_hint: "RT-AB**",
					suggested_machine_id: null,
					suggested_display_name: null,
					created_by: "colt-shine",
					created_at: 1797610000,
					expires_at: 1797613600,
					used_at: null,
					used_by_machine_id: null,
					status: "active",
				},
			],
			server_time: 1797610100,
		};
		expect(isPairingCodesResponse(list)).toBe(true);
		expect(isPairingCodesResponse({ pairing_codes: [{}], server_time: 10 })).toBe(false);
	});

	it("validates revoke, update, and remove machine responses", () => {
		expect(isRevokePairingResponse({ revoked: true, code_id: "pair_1234abcd" })).toBe(true);
		expect(
			isUpdateMachineResponse({
				machine_id: "pendragon",
				display_name: "Pendragon Lab",
				scan_interval_secs: 1800,
			}),
		).toBe(true);
		expect(
			isRevokeMachineResponse({
				machine_id: "laptop",
				revoked_count: 1,
				has_static_env_token: false,
				note: null,
			}),
		).toBe(true);
		expect(
			isRemoveMachineResponse({
				machine_id: "laptop",
				removed: true,
				deleted_snapshots: 5,
				revoked_tokens: 1,
				has_static_env_token: false,
			}),
		).toBe(true);
		expect(
			isMcpTokenCreated({
				token_id: "mcpt_1234",
				token: "rtm_abcd",
				label: "Hub Read",
				scope: "read",
				created_at: 1797610000,
			}),
		).toBe(true);
		expect(
			isMcpTokensListResponse({
				tokens: [
					{
						token_id: "mcpt_1234",
						label: "Hub Read",
						scope: "read",
						created_at: 1797610000,
						last_used_at: null,
						revoked_at: null,
						active: true,
					},
				],
				server_time: 1797610010,
			}),
		).toBe(true);
		expect(isRevokeMcpTokenResponse({ revoked: true, token_id: "mcpt_1234" })).toBe(true);
	});
});
