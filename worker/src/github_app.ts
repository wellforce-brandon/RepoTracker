export type FetchFn = typeof fetch;

const PKCS8_RSA_ALGO_ID = new Uint8Array([
	0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
]);

function encodeDerLength(len: number): Uint8Array {
	if (len < 128) return new Uint8Array([len]);
	const bytes: number[] = [];
	let rem = len;
	while (rem > 0) {
		bytes.unshift(rem & 0xff);
		rem >>>= 8;
	}
	return new Uint8Array([0x80 | bytes.length, ...bytes]);
}

function derWrap(tag: number, content: Uint8Array): Uint8Array {
	const lenBytes = encodeDerLength(content.length);
	const out = new Uint8Array(1 + lenBytes.length + content.length);
	out[0] = tag;
	out.set(lenBytes, 1);
	out.set(content, 1 + lenBytes.length);
	return out;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
	const total = chunks.reduce((sum, c) => sum + c.length, 0);
	const out = new Uint8Array(total);
	let offset = 0;
	for (const c of chunks) {
		out.set(c, offset);
		offset += c.length;
	}
	return out;
}

function base64ToBytes(b64: string): Uint8Array {
	const bin = atob(b64);
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) {
		bytes[i] = bin.charCodeAt(i);
	}
	return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
	let bin = "";
	for (const b of bytes) {
		bin += String.fromCharCode(b);
	}
	return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function stringToBase64Url(input: string): string {
	return bytesToBase64Url(new TextEncoder().encode(input));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
	const copy = new Uint8Array(bytes.byteLength);
	copy.set(bytes);
	return copy.buffer;
}

/**
 * Converts a PEM-encoded RSA private key (PKCS#1 or PKCS#8) into PKCS#8 DER bytes
 * compatible with WebCrypto `crypto.subtle.importKey("pkcs8", ...)`.
 */
export function pemToPkcs8Der(pemInput: string): Uint8Array {
	const normalized = pemInput.replace(/\\n/g, "\n").trim();
	const isPkcs1 = normalized.includes("BEGIN RSA PRIVATE KEY");
	const isPkcs8 = normalized.includes("BEGIN PRIVATE KEY");
	if (!isPkcs1 && !isPkcs8) {
		throw new Error("Unsupported GitHub App private key PEM format");
	}
	const body = normalized
		.replace(/-----BEGIN [A-Z0-9 ]+-----/g, "")
		.replace(/-----END [A-Z0-9 ]+-----/g, "")
		.replace(/\s+/g, "");
	const rawDer = base64ToBytes(body);
	if (isPkcs8) {
		return rawDer;
	}
	// Wrap PKCS#1 RSAPrivateKey in PKCS#8 PrivateKeyInfo:
	// SEQUENCE { INTEGER 0, AlgorithmIdentifier (rsaEncryption), OCTET STRING (pkcs1Der) }
	const version = new Uint8Array([0x02, 0x01, 0x00]);
	const privateKeyOctet = derWrap(0x04, rawDer);
	return derWrap(0x30, concatBytes(version, PKCS8_RSA_ALGO_ID, privateKeyOctet));
}

export async function mintGitHubAppJwt(
	appId: string,
	privateKeyPem: string,
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<string> {
	const cleanAppId = appId.trim();
	if (!cleanAppId) {
		throw new Error("GITHUB_APP_ID is empty");
	}
	const header = stringToBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
	const payload = stringToBase64Url(
		JSON.stringify({
			iat: nowSecs - 60,
			exp: nowSecs + 540,
			iss: cleanAppId,
		}),
	);
	const signingInput = `${header}.${payload}`;
	const pkcs8 = pemToPkcs8Der(privateKeyPem);
	const key = await crypto.subtle.importKey(
		"pkcs8",
		toArrayBuffer(pkcs8),
		{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
		false,
		["sign"],
	);
	const signature = await crypto.subtle.sign(
		"RSASSA-PKCS1-v1_5",
		key,
		new TextEncoder().encode(signingInput),
	);
	return `${signingInput}.${bytesToBase64Url(new Uint8Array(signature))}`;
}

export interface AppInstallationInfo {
	id: number;
	permissions: Record<string, string>;
}

export async function fetchAppInstallations(
	jwt: string,
	fetchImpl: FetchFn = fetch,
): Promise<Map<string, AppInstallationInfo>> {
	const res = await fetchImpl("https://api.github.com/app/installations?per_page=100", {
		headers: {
			Authorization: `Bearer ${jwt}`,
			Accept: "application/vnd.github+json",
			"User-Agent": "RepoTracker-Worker/1.18",
		},
	});
	if (!res.ok) {
		throw new Error(`GitHub app installations fetch failed (${res.status})`);
	}
	const data = (await res.json()) as Array<{
		id?: number;
		account?: { login?: string } | null;
		permissions?: Record<string, string> | null;
	}>;
	const map = new Map<string, AppInstallationInfo>();
	for (const inst of data) {
		const login = inst.account?.login?.trim().toLowerCase();
		if (login && typeof inst.id === "number" && Number.isFinite(inst.id)) {
			map.set(login, {
				id: inst.id,
				permissions:
					inst.permissions && typeof inst.permissions === "object" ? inst.permissions : {},
			});
		}
	}
	return map;
}

export async function mintInstallationToken(
	jwt: string,
	installationId: number,
	fetchImpl: FetchFn = fetch,
): Promise<{ token: string; expiresAt: number }> {
	const res = await fetchImpl(
		`https://api.github.com/app/installations/${encodeURIComponent(String(installationId))}/access_tokens`,
		{
			method: "POST",
			headers: {
				Authorization: `Bearer ${jwt}`,
				Accept: "application/vnd.github+json",
				"User-Agent": "RepoTracker-Worker/1.15",
			},
		},
	);
	if (!res.ok) {
		throw new Error(`GitHub installation token mint failed (${res.status})`);
	}
	const data = (await res.json()) as { token?: string; expires_at?: string };
	if (!data.token) {
		throw new Error("GitHub installation token response missing token");
	}
	const parsedExp = data.expires_at ? Date.parse(data.expires_at) : Number.NaN;
	return {
		token: data.token,
		expiresAt: Number.isFinite(parsedExp) ? Math.floor(parsedExp / 1000) : 0,
	};
}
