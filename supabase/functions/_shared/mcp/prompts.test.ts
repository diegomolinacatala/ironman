import assert from 'node:assert/strict';
import test from 'node:test';
import { silentLogger } from '../log.ts';
import { emptyState, fakeStore, fixedNow, USER } from '../testing/fakes.ts';
import { dispatchMessage } from './dispatch.ts';
import type { DispatchDeps } from './dispatch.ts';
import { MCP_INSTRUCTIONS } from './instructions.ts';
import { createToolRegistry } from './tools/index.ts';

const deps: DispatchDeps = {
  tools: createToolRegistry(),
  instructions: MCP_INSTRUCTIONS,
  toolContext: () => ({ userId: USER, store: fakeStore(emptyState()), now: fixedNow, logger: silentLogger }),
  logger: silentLogger,
};

const MODERN = '2026-07-28';
const META = { 'io.modelcontextprotocol/protocolVersion': MODERN };

async function legacy(method: string, params?: Record<string, unknown>) {
  return dispatchMessage({ jsonrpc: '2.0', id: 1, method, params }, new Headers({ 'mcp-protocol-version': '2025-11-25' }), deps);
}

async function modern(method: string, params: Record<string, unknown> = {}) {
  const headers = new Headers({ 'mcp-protocol-version': MODERN, 'mcp-method': method });
  return dispatchMessage({ jsonrpc: '2.0', id: 1, method, params: { ...params, _meta: META } }, headers, deps);
}

const result = (r: { body: Record<string, unknown> | null }): Record<string, unknown> => r.body?.result as Record<string, unknown>;
const errorCode = (r: { body: Record<string, unknown> | null }): number => (r.body?.error as { code: number }).code;
const firstText = (r: { body: Record<string, unknown> | null }): string =>
  ((result(r).messages as { content: { text: string } }[])[0] as { content: { text: string } }).content.text;

test('prompts/list returns the four Spanish prompts in both eras', async () => {
  for (const reply of [await legacy('prompts/list'), await modern('prompts/list')]) {
    const prompts = result(reply).prompts as { name: string; title: string; arguments: { name: string; required: boolean }[] }[];
    assert.deepEqual(prompts.map((p) => p.title), ['Revisa mi semana', 'Reajusta por un imprevisto', 'Mi informe de hoy', 'Planifica las próximas semanas']);
    assert.deepEqual(prompts[1].arguments.map((a) => [a.name, a.required]), [['que_ha_pasado', false]]);
    assert.deepEqual(prompts[3].arguments.map((a) => [a.name, a.required]), [['semanas', false]]);
  }
  assert.equal(result(await modern('prompts/list')).resultType, 'complete');
});

test('prompts/get builds the message, with the optional argument, in both eras', async () => {
  const legacyReply = await legacy('prompts/get', { name: 'reajustar_por_un_imprevisto', arguments: { que_ha_pasado: 'Me duele el gemelo' } });
  assert.match(firstText(legacyReply), /Me duele el gemelo/);
  assert.match(firstText(legacyReply), /agenda/);
  const modernReply = await modern('prompts/get', { name: 'planificar_proximas_semanas', arguments: { semanas: '6' } });
  assert.equal(result(modernReply).resultType, 'complete');
  assert.match(firstText(modernReply), /próximas 6 semanas/);
  assert.match(firstText(await legacy('prompts/get', { name: 'planificar_proximas_semanas' })), /próximas 4 semanas/);
  assert.match(firstText(await legacy('prompts/get', { name: 'revisar_mi_semana' })), /No apliques nada/);
});

test('prompts/get answers -32602 for an unknown prompt, a missing name and bad arguments', async () => {
  const bad = [
    { name: 'no_existe' },
    {},
    { name: 'revisar_mi_semana', arguments: { otra: 'x' } },
    { name: 'planificar_proximas_semanas', arguments: { semanas: '0' } },
    { name: 'planificar_proximas_semanas', arguments: { semanas: '9' } },
    { name: 'planificar_proximas_semanas', arguments: { semanas: 'muchas' } },
    { name: 'reajustar_por_un_imprevisto', arguments: { que_ha_pasado: 5 } },
    { name: 'reajustar_por_un_imprevisto', arguments: { que_ha_pasado: 'x'.repeat(501) } },
    { name: 'revisar_mi_semana', arguments: 'texto' },
  ];
  for (const params of bad) {
    assert.equal(errorCode(await legacy('prompts/get', params)), -32602, JSON.stringify(params));
    assert.equal(errorCode(await modern('prompts/get', params)), -32602, JSON.stringify(params));
  }
});
