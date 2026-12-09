const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '../../js/02_principal.js'), 'utf8');

function extract(startMarker, endMarker, returnName, parameters = '') {
  const start = appSource.indexOf(startMarker);
  const end = appSource.indexOf(endMarker, start);
  assert(start >= 0 && end > start, `função ${returnName} encontrada`);
  return new Function(parameters, `${appSource.slice(start, end)}\\nreturn ${returnName};`);
}

const CAMPOS_CRIANCA = ['nomePet', 'fundoAtual', 'moedas', 'tarefas', 'streak'];
const CAMPOS_PRIVADOS_PAIS = ['pinHash', 'emailRecuperacao'];

const serializarEstado = extract(
  'function estadoCompartilhadoParaSincronizar(',
  'function perfisCriancaParaSincronizar(',
  'estadoCompartilhadoParaSincronizar',
  'CAMPOS_CRIANCA, acessoFamiliar'
)(CAMPOS_CRIANCA, { role: 'child' });

const serializarPerfis = extract(
  'function perfisCriancaParaSincronizar(',
  'function perfisInfoParaSincronizar(',
  'perfisCriancaParaSincronizar',
  'CAMPOS_CRIANCA'
)(CAMPOS_CRIANCA);

const restaurarPet = extract(
  'function restaurarPetEscolhidoDuranteSync(',
  'function aplicarPrivadosPaisLocal(',
  'restaurarPetEscolhidoDuranteSync',
  'estado, petAtualPendenteSync, salvarLocalmente'
);

test('sincronização infantil não envia campos privados dos responsáveis', () => {
  const serializar = serializarEstado({ role: 'child' });
  const estado = { moedas: 10, pinHash: 'segredo', emailRecuperacao: 'x@y.com', tarefas: [] };
  const resultado = serializar(estado);
  assert.equal(resultado.pinHash, undefined);
  assert.equal(resultado.emailRecuperacao, undefined);
  assert.equal(resultado.moedas, undefined);
});

test('perfil da criança mantém dados próprios e não mistura tarefas no estado familiar', () => {
  const serializar = serializarPerfis();
  const origem = {
    criancaAtivaId: 'c1',
    criancas: { c1: { nome: 'Ana' } },
    criancasDados: { c1: { nomePet: 'Gato', moedas: 12 } },
    nomePet: 'Axolote',
    moedas: 25,
    tarefas: [{ id: 't1' }]
  };
  const resultado = serializar(origem);
  assert.equal(resultado.c1.nomePet, 'Axolote');
  assert.equal(resultado.c1.moedas, 25);
  assert.equal(resultado.c1.tarefas, undefined);
});

test('restaura a escolha recente do pet após a sincronização', () => {
  const estado = { petAtual: 'gato' };
  let salvo = false;
  const restaurar = restaurarPet(estado, 'axolote', () => { salvo = true; });
  restaurar();
  assert.equal(estado.petAtual, 'axolote');
  assert.equal(salvo, true);
});
