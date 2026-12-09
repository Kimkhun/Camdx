// Deny-by-default access policy, read from deploy/policies.yaml.
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { z } from 'zod';

const policySchema = z.strictObject({
  members: z.record(z.string(), z.strictObject({ id: z.string(), label: z.string() })),
  purposes: z.record(z.string(), z.string()),
  rules: z.array(
    z.strictObject({
      client: z.string(),
      service: z.string(),
      purposes: z.array(z.string()).min(1),
      request_fields: z.array(z.string()),
      response_fields: z.array(z.string()),
    }),
  ),
});

export type Policy = z.infer<typeof policySchema>;
export type Rule = Policy['rules'][number];

export const parsePolicy = (text: string): Policy => policySchema.parse(parse(text));
export const loadPolicy = (file: string): Policy => parsePolicy(readFileSync(file, 'utf8'));

export function memberKey(policy: Policy, memberId: string): string | undefined {
  return Object.keys(policy.members).find((k) => policy.members[k].id === memberId);
}

/** "registry/birth-notifications" -> "KH-DEMO/GOV/MOI/civil-registry/birth-notifications" */
export function xroadServiceId(policy: Policy, service: string): string {
  const [provider, ...code] = service.split('/');
  const member = policy.members[provider];
  if (!member) throw new Error(`unknown provider ${provider}`);
  return `${member.id}/${code.join('/')}`;
}

export function serviceFromXroadId(policy: Policy, serviceId: string): { provider: string; code: string; service: string } | undefined {
  for (const [key, member] of Object.entries(policy.members)) {
    if (serviceId.startsWith(`${member.id}/`)) {
      const code = serviceId.slice(member.id.length + 1);
      if (!/^[a-z]+(-[a-z]+)*(\/[a-z]+(-[a-z]+)*)*$/.test(code)) return undefined;
      return { provider: key, code, service: `${key}/${code}` };
    }
  }
  return undefined;
}

export type Decision = { allowed: true; rule: Rule } | { allowed: false; reason: string };

export function evaluate(
  policy: Policy,
  req: { client: string; service: string; purpose: string; requestedFields?: string[]; requestFields?: string[] },
): Decision {
  const who = req.client.toUpperCase();
  const rules = policy.rules.filter((r) => r.client === req.client && r.service === req.service);
  const requested = req.requestedFields ?? [];

  if (!req.purpose) return { allowed: false, reason: 'no purpose code given' };
  if (!(req.purpose in policy.purposes)) return { allowed: false, reason: `unknown purpose ${req.purpose}` };
  if (rules.length === 0) return { allowed: false, reason: `no rule allows ${who} to call ${req.service}` };
  const rule = rules.find((r) => r.purposes.includes(req.purpose));
  if (!rule) return { allowed: false, reason: `purpose ${req.purpose} not allowed for ${who} on ${req.service}` };

  for (const field of requested) {
    if (!rule.response_fields.includes(field)) {
      return { allowed: false, reason: `field ${field} not allowed for ${who} / purpose ${req.purpose}` };
    }
  }
  for (const field of req.requestFields ?? []) {
    if (!rule.request_fields.includes(field)) {
      return { allowed: false, reason: `request field ${field} may not be sent by ${who} to ${req.service}` };
    }
  }
  return { allowed: true, rule };
}

/**
 * Keeps only allowed fields. "items.action" means: in the list "items", keep "action".
 * Returns the names of anything removed so the gateway can log it.
 */
export function filterFields(data: unknown, allowed: string[]): { data: Record<string, unknown>; stripped: string[] } {
  const stripped = new Set<string>();
  const walk = (value: unknown, prefix: string): unknown => {
    if (Array.isArray(value)) return value.map((v) => walk(v, prefix));
    if (value === null || typeof value !== 'object') return value;
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (allowed.includes(path)) out[key] = v; // an allowed field is kept whole (dates, lists of values)
      else if (allowed.some((a) => a.startsWith(`${path}.`)) && v !== null && typeof v === 'object') out[key] = walk(v, path);
      else stripped.add(path);
    }
    return out;
  };
  const result = data !== null && typeof data === 'object' && !Array.isArray(data) ? walk(data, '') : {};
  return { data: result as Record<string, unknown>, stripped: [...stripped] };
}
