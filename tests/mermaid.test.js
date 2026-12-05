'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { AISBP, smallProject } = require('./helpers');
const { Model, Mermaid } = AISBP;

test('Mermaid exports nested containers, isolated nodes, directed edges and selected network links', () => {
  const { project, nodes: [app, vault, network] } = smallProject(AISBP, ['function-app', 'key-vault', 'virtual-network']);
  Model.updateNode(project, app.id, { network: [network.id] });
  Model.addConnection(project, app.id, vault.id, { label: 'Request', direction: 'bidirectional' });
  Model.addConnection(project, vault.id, app.id, { kind: 'dependency', label: 'Uses' });
  Model.addConnection(project, app.id, network.id, { kind: 'network', direction: 'bidirectional' });
  const before = JSON.stringify(project);
  const source = Mermaid.toMermaid(project);
  assert.match(source, /^flowchart LR\n/);
  assert.equal((source.match(/subgraph /g) || []).length, 2);
  assert.match(source, /n3 <-->\|"Request"\| n4/);
  assert.match(source, /n4 -\.->\|"Uses"\| n3/);
  assert.match(source, /n3 <-\.-> n5/);
  assert.match(source, /n3 -\.->\|"attached to network"\| n5/);
  assert.equal(JSON.stringify(project), before);
  project.settings.diagram.hiddenContainers = ['subscription'];
  Model.addConnection(project, Object.values(project.nodes)[0].id, app.id, { label: 'Hidden endpoint' });
  const hidden = Mermaid.toMermaid(project);
  assert.equal((hidden.match(/subgraph /g) || []).length, 1);
  assert.ok(!hidden.includes('Hidden endpoint'));
  assert.match(hidden, /n3\["/);
  project.settings.diagram.detailLevel = 'high';
  assert.ok(!Mermaid.toMermaid(project).includes('attached to network'));
  project.settings.diagram.showConnectionLabels = false;
  assert.ok(!Mermaid.toMermaid(project).includes('Request'));
});

test('Mermaid labels and Markdown details treat hostile text as data', () => {
  const project = Model.createProject({ name: '<script>bad</script>\n# title' });
  const hostile = '"]\nend\nclick n1 "https://example.test"\n``` & #quot; | <img src=x>';
  const node = Model.addNode(project, 'annotation-text', null, { attributes: { content: hostile } });
  Model.updateNode(project, node.id, { custom: [{ key: 'a|b', value: hostile }], tags: [{ key: 'tag', value: 'hidden|value' }] });
  const source = Mermaid.toMermaid(project);
  assert.equal(source.trimEnd().split('\n').length, 2);
  assert.ok(!source.includes('<img') && !source.includes('```') && !source.includes('#quot;'));
  assert.match(source, /#34;#93;<br\/>end/);
  assert.match(source, /#35;quot;/);
  const markdown = Mermaid.toMarkdown(project);
  assert.ok(!markdown.includes('<script>') && !markdown.includes('<img'));
  assert.match(markdown, /a\\\|b/);
  assert.match(markdown, /hidden\\\|value/);
  assert.equal((markdown.match(/^```/gm) || []).length, 2);
});

test('Markdown contains hidden resources, inherited fields and connection metadata without mutating the project', () => {
  const { project, sub, nodes: [vault, app] } = smallProject(AISBP, ['key-vault', 'function-app']);
  const tenant = Model.addNode(project, 'azure-tenant', null, { attributes: { tenantId: 'tenant-id', primaryDomain: 'tenant.example' } });
  Model.reparent(project, sub.id, tenant.id);
  Model.updateNode(project, sub.id, { attributes: { subscriptionId: 'subscription-id' } });
  Model.updateNode(project, vault.id, { attributes: { description: 'Hidden description' } });
  project.settings.diagram.hiddenContainers = ['azure-tenant', 'subscription'];
  project.settings.diagram.detailLevel = 'high';
  Model.addConnection(project, app.id, vault.id, { kind: 'access', attributes: { protocol: 'HTTPS' }, label: 'Read' });
  const before = JSON.stringify(project);
  const markdown = Mermaid.toMarkdown(project);
  assert.match(markdown, /tenant-id/);
  assert.match(markdown, /tenant\.example/);
  assert.match(markdown, /subscription-id/);
  assert.match(markdown, /Hidden description/);
  assert.match(markdown, /Data access \| forward \| Read \| protocol: HTTPS/);
  assert.equal(JSON.stringify(project), before);
});

test('Mermaid supports empty projects and childless containers', () => {
  const project = Model.createProject();
  assert.match(Mermaid.toMermaid(project), /%% Empty diagram/);
  Model.addNode(project, 'subscription', null, {});
  const source = Mermaid.toMermaid(project);
  assert.match(source, /n1\["/);
  assert.ok(!source.includes('subgraph'));
});
