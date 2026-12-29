function isPrivateIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  if (
    !Number.isInteger(a) ||
    !Number.isInteger(b) ||
    !Number.isInteger(c) ||
    !Number.isInteger(d) ||
    a < 0 || a > 255 ||
    b < 0 || b > 255 ||
    c < 0 || c > 255 ||
    d < 0 || d > 255
  ) {
    return true;
  }
  if (a === 0) return true; // 0.0.0.0/8 ("this" network)
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 (IETF protocol assignments)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
  return false;
}

function isPrivateIpv6(host: string): boolean {
  const h = host.toLowerCase();
  if (
    h === "::1" ||
    h === "::" ||
    h === "0:0:0:0:0:0:0:1" ||
    h === "0:0:0:0:0:0:0:0"
  ) {
    return true;
  }
  // Link-local (fe80::/10) and Unique Local Addresses (fc00::/7)
  if (/^fe[89ab][0-9a-f]:/.test(h) || /^f[cd][0-9a-f]{2}:/.test(h)) {
    return true;
  }
  // IPv4-mapped IPv6 in dotted form: ::ffff:127.0.0.1
  const mappedDotted = h.match(/^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (mappedDotted) {
    return isPrivateIpv4Octets(
      Number(mappedDotted[1]),
      Number(mappedDotted[2]),
      Number(mappedDotted[3]),
      Number(mappedDotted[4])
    );
  }
  // IPv4-mapped IPv6 in canonical hex form (Node WHATWG URL): ::ffff:7f00:1
  const mappedHex = h.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = Number.parseInt(mappedHex[1] ?? "0", 16);
    const lo = Number.parseInt(mappedHex[2] ?? "0", 16);
    return isPrivateIpv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff);
  }
  return false;
}

export function isSafePublicUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    if (u.username || u.password) return false;

    const rawHost = u.hostname.toLowerCase();
    const unbracketed =
      rawHost.startsWith("[") && rawHost.endsWith("]")
        ? rawHost.slice(1, -1)
        : rawHost;
    const host = unbracketed.replace(/\.+$/, "");

    if (!host) return false;
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.endsWith(".home.arpa")
    ) {
      return false;
    }

    if (host.includes(":")) {
      return !isPrivateIpv6(host);
    }

    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      return !isPrivateIpv4Octets(
        Number(ipv4[1]),
        Number(ipv4[2]),
        Number(ipv4[3]),
        Number(ipv4[4])
      );
    }

    return true;
  } catch {
    return false;
  }
}

export function resolveSameOriginUrl(
  base: string,
  relPath?: string,
  query?: Record<string, string | number | boolean>
): URL | null {
  try {
    const cleanBase = base.split("#")[0] ?? "";
    const baseUrl = new URL(cleanBase);
    let target: URL;
    const trimmedPath = (relPath || "").trim();
    if (trimmedPath) {
      // Reject explicit scheme or protocol-relative paths upfront
      if (/^[a-z][a-z0-9+.-]*:/i.test(trimmedPath) || trimmedPath.startsWith("//")) {
        return null;
      }
      target = new URL(
        trimmedPath.replace(/^\/+/, ""),
        `${baseUrl.toString().replace(/\/+$/, "")}/`
      );
    } else {
      target = new URL(baseUrl.toString());
    }

    if (target.origin !== baseUrl.origin) {
      return null;
    }

    if (query && typeof query === "object") {
      for (const [k, v] of Object.entries(query)) {
        target.searchParams.set(k, String(v));
      }
    }

    return target;
  } catch {
    return null;
  }
}
