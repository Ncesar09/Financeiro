'use strict';

/* ===== Configurações ===== */
const CHAVE = 'fismo.v1';
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
               'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const COR_ENTRADA = '#2e7d32';
const COR_SAIDA = '#c62828';
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const brl = (centavos) => moeda.format(centavos / 100);

/* ===== Dados (valores guardados em CENTAVOS, para não ter erro de arredondamento) ===== */
let estado = carregar();
const agora = new Date();
let vis = { ano: agora.getFullYear(), mes: agora.getMonth() };  // mês exibido na tela "Mês"
let anoResumo = agora.getFullYear();
let filtro = 'todos';   // 'todos', 'in' ou 'out'
let filtroCat = null;   // categoria escolhida na tela Mês (null = todas)
let telaAtual = 'lancar';

function carregar() {
  try {
    const d = JSON.parse(localStorage.getItem(CHAVE));
    if (d && Array.isArray(d.lancamentos)) {
      return { saldoInicial: Number.isInteger(d.saldoInicial) ? d.saldoInicial : 0, lancamentos: d.lancamentos,
               pendencias: Array.isArray(d.pendencias) ? d.pendencias : [] };
    }
  } catch (e) { /* sem dados ainda */ }
  return { saldoInicial: 0, lancamentos: [], pendencias: [] };
}

function salvar() {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(estado));
    return true;
  } catch (e) {
    alert('Não foi possível salvar neste aparelho: ' + e.message);
    return false;
  }
}

function novoId() {
  return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
}

function dataHoje() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

/* "1.234,56" ou "1234,56" ou "1234.56"  ->  123456 (centavos). Devolve null se for inválido. */
function parseValor(texto) {
  let t = String(texto).trim().replace(/\s|R\$/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
}

/* ===== Categorias e datas ===== */
const CATEGORIAS_BASE = ['Mercado', 'Farmácia', 'Moradia', 'Transporte', 'Saúde', 'Lazer', 'Roupas', 'Educação', 'Outros'];

function normCat(t) {
  t = String(t || '').trim().slice(0, 30);
  return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : '';
}

function atualizarListaCategorias() {
  const usadas = estado.lancamentos.map((l) => l.cat).concat(estado.pendencias.map((p) => p.cat)).filter(Boolean);
  $('lista-cats').replaceChildren(...[...new Set([...CATEGORIAS_BASE, ...usadas])].map((c) => {
    const o = document.createElement('option');
    o.value = c;
    return o;
  }));
}

function somarMeses(dataStr, k) {            // "2026-01-31" + 1 mês -> "2026-02-28"
  const [a, m, d] = dataStr.split('-').map(Number);
  const alvo = new Date(a, m - 1 + k, 1);
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  return alvo.getFullYear() + '-' + pad(alvo.getMonth() + 1) + '-' + pad(Math.min(d, ultimo));
}

function somaDias(dataStr, k) {
  const [a, m, d] = dataStr.split('-').map(Number);
  const x = new Date(a, m - 1, d + k);
  return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
}

const dataBr = (s) => s.slice(8, 10) + '/' + s.slice(5, 7);

/* ===== Cálculos ===== */
const prefixo = (ano, mes) => ano + '-' + pad(mes + 1);          // "2026-04"
const sinal = (l) => (l.tipo === 'in' ? l.valor : -l.valor);

function saldoAntes(ano, mes) {
  const p = prefixo(ano, mes);
  return estado.saldoInicial + estado.lancamentos
    .filter((l) => l.data.slice(0, 7) < p)
    .reduce((soma, l) => soma + sinal(l), 0);
}

function totaisMes(ano, mes) {
  const p = prefixo(ano, mes);
  let ent = 0, sai = 0;
  for (const l of estado.lancamentos) {
    if (l.data.slice(0, 7) !== p) continue;
    if (l.tipo === 'in') ent += l.valor; else sai += l.valor;
  }
  const ini = saldoAntes(ano, mes);
  return { ini, ent, sai, fim: ini + ent - sai };
}

/* ===== Telas ===== */
function mostrarTela(nome) {
  telaAtual = nome;
  document.querySelectorAll('.tela').forEach((s) => s.classList.toggle('ativa', s.id === 'tela-' + nome));
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('ativa', b.dataset.tela === nome));
  if (nome === 'mes') renderMes();
  if (nome === 'resumo') renderResumo();
  if (nome === 'futuros') renderFuturos();
  if (nome === 'ajustes') renderAjustes();
  window.scrollTo(0, 0);
}

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

let temporizadorAviso;
function aviso(msg, erro) {
  const p = $('aviso');
  p.textContent = msg;
  p.className = erro ? 'erro' : '';
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => { p.textContent = ''; }, 4000);
}

/* ----- Tela: Lançar ----- */
$('form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const data = $('data').value;
  const desc = $('desc').value.trim();
  const valor = parseValor($('valor').value);
  const tipo = document.querySelector('input[name="tipo"]:checked').value;

  if (!data || !desc) return aviso('Preencha a data e a descrição.', true);
  if (valor === null || valor === 0) return aviso('Valor inválido. Exemplo: 1234,56', true);

  const lanc = { id: novoId(), data, desc, tipo, valor };
  if (tipo === 'out') lanc.cat = normCat($('cat').value);
  estado.lancamentos.push(lanc);
  if (!salvar()) return;

  $('desc').value = '';
  $('valor').value = '';
  $('cat').value = '';
  atualizarListaCategorias();
  aviso('Lançamento salvo em ' + MESES[Number(data.slice(5, 7)) - 1] + '!', false);
  $('desc').focus();
});

/* ----- Tela: Mês ----- */
function renderMes() {
  $('mes-titulo').textContent = MESES[vis.mes] + ' de ' + vis.ano;
  const t = totaisMes(vis.ano, vis.mes);
  $('m-ini').textContent = brl(t.ini);
  $('m-ent').textContent = brl(t.ent);
  $('m-sai').textContent = brl(t.sai);
  $('m-fim').textContent = brl(t.fim);

  const p = prefixo(vis.ano, vis.mes);
  renderCategorias(p);
  const itens = estado.lancamentos
    .filter((l) => l.data.slice(0, 7) === p)
    .filter((l) => filtro === 'todos' || l.tipo === filtro)
    .filter((l) => !filtroCat || (l.tipo === 'out' && (l.cat || 'Sem categoria') === filtroCat))
    .sort((a, b) => a.data.localeCompare(b.data) || String(a.id).localeCompare(String(b.id)));

  const ul = $('lista');
  ul.replaceChildren();
  $('vazio').hidden = itens.length > 0;
  $('vazio').textContent = filtro === 'in' ? 'Nenhuma entrada neste mês.'
                         : filtro === 'out' ? 'Nenhuma despesa neste mês.'
                         : 'Nenhum lançamento neste mês.';

  for (const l of itens) {
    const li = el('li', l.tipo === 'in' ? 'in' : 'out');
    const btn = el('button', 'x', '✕');
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Excluir lançamento');
    btn.addEventListener('click', () => excluir(l.id));
    li.append(
      el('span', 'dia', l.data.slice(8, 10) + '/' + l.data.slice(5, 7)),
      descricaoItem(l),
      el('span', 'val', (l.tipo === 'in' ? '+ ' : '− ') + brl(l.valor)),
      btn
    );
    ul.append(li);
  }
}

function descricaoItem(l) {
  const d = el('span', 'desc', l.desc + (l.cat ? ' · ' + l.cat : ''));
  if (l.tipo === 'out') d.addEventListener('click', () => editarCategoria(l.id));
  return d;
}

function editarCategoria(id) {
  const l = estado.lancamentos.find((x) => x.id === id);
  if (!l) return;
  const novo = prompt('Categoria de "' + l.desc + '" (ex.: Mercado, Farmácia):', l.cat || '');
  if (novo === null) return;
  l.cat = normCat(novo);
  salvar();
  atualizarListaCategorias();
  renderMes();
}

/* Total das despesas do mês por categoria; tocar em uma categoria filtra a lista */
function renderCategorias(p) {
  const box = $('categorias');
  box.replaceChildren();
  const soma = {};
  let total = 0;
  if (filtro !== 'in') {
    for (const l of estado.lancamentos) {
      if (l.tipo !== 'out' || l.data.slice(0, 7) !== p) continue;
      const c = l.cat || 'Sem categoria';
      soma[c] = (soma[c] || 0) + l.valor;
      total += l.valor;
    }
  }
  if (filtroCat && !soma[filtroCat]) filtroCat = null;
  const linhas = Object.entries(soma).sort((a, b) => b[1] - a[1]);
  box.hidden = linhas.length === 0;
  if (!linhas.length) return;
  box.append(el('h3', '', 'Despesas por categoria'));
  for (const [c, v] of linhas) {
    const pct = Math.round((v / total) * 100);
    const b = el('button', 'cat' + (filtroCat === c ? ' ativa' : ''));
    b.type = 'button';
    b.style.setProperty('--pct', pct + '%');
    b.append(el('span', 'cat-nome', c), el('span', 'cat-val', brl(v) + ' · ' + pct + '%'));
    b.addEventListener('click', () => { filtroCat = filtroCat === c ? null : c; renderMes(); });
    box.append(b);
  }
  box.append(el('p', 'ajuda', 'Toque numa categoria para ver só ela. Toque na descrição de uma despesa para mudar a categoria.'));
}

function excluir(id) {
  const l = estado.lancamentos.find((x) => x.id === id);
  if (!l) return;
  if (!confirm('Excluir "' + l.desc + '" (' + brl(l.valor) + ')?')) return;
  estado.lancamentos = estado.lancamentos.filter((x) => x.id !== id);
  salvar();
  renderMes();
}

function mudarMes(delta) {
  let m = vis.mes + delta, a = vis.ano;
  if (m < 0) { m = 11; a--; }
  if (m > 11) { m = 0; a++; }
  vis = { ano: a, mes: m };
  renderMes();
}

/* ----- Tela: Resumo ----- */
function linhaTabela(nome, ent, sai, fim, total) {
  const tr = document.createElement('tr');
  if (total) tr.className = 'total';
  [nome, brl(ent), brl(sai), brl(fim)].forEach((texto, i) => {
    const td = el('td', i === 1 ? 'in' : i === 2 ? 'out' : '', texto);
    tr.append(td);
  });
  return tr;
}

function renderResumo() {
  $('ano-titulo').textContent = anoResumo;
  const dados = MESES.map((nome, i) => Object.assign({ nome }, totaisMes(anoResumo, i)));
  const tb = $('tabela-resumo');
  tb.replaceChildren();
  dados.forEach((d) => tb.append(linhaTabela(d.nome, d.ent, d.sai, d.fim, false)));
  const totEnt = dados.reduce((s, d) => s + d.ent, 0);
  const totSai = dados.reduce((s, d) => s + d.sai, 0);
  tb.append(linhaTabela('Total do ano', totEnt, totSai, dados[11].fim, true));
  desenharGrafico(dados);
}

function passoBonito(x) {
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

function desenharGrafico(dados) {
  const cv = $('grafico');
  const w = cv.clientWidth;
  const h = 260;
  if (!w) return;
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);

  const esq = 52, dir = 8, topo = 12, base = 26;
  const alt = h - topo - base;
  const maxReais = Math.max(1, ...dados.map((d) => Math.max(d.ent, d.sai))) / 100;
  const passo = passoBonito(maxReais / 4);
  const topoReais = Math.ceil(maxReais / passo) * passo;

  g.font = '11px system-ui, sans-serif';
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  for (let v = 0; v <= topoReais + 1e-9; v += passo) {
    const y = topo + alt - (v / topoReais) * alt;
    g.strokeStyle = '#e3e3e3';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(esq, y); g.lineTo(w - dir, y); g.stroke();
    g.fillStyle = '#666';
    g.fillText(v.toLocaleString('pt-BR'), esq - 6, y);
  }

  const larg = (w - esq - dir) / 12;
  const bw = Math.max(3, larg * 0.32);
  dados.forEach((d, i) => {
    const centro = esq + i * larg + larg / 2;
    const barra = (centavos, cor, x) => {
      const hh = (centavos / 100 / topoReais) * alt;
      g.fillStyle = cor;
      g.fillRect(x, topo + alt - hh, bw, hh);
    };
    barra(d.ent, COR_ENTRADA, centro - bw - 1);
    barra(d.sai, COR_SAIDA, centro + 1);
    g.fillStyle = '#444';
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.fillText(MESES_CURTOS[i], centro, topo + alt + 6);
  });
}

/* ----- Tela: Gastos futuros ----- */
const situacao = (p, hoje) => (p.venc < hoje ? 'vencida' : p.venc === hoje ? 'hoje' : 'aberta');

function renderFuturos() {
  const hoje = dataHoje();
  const abertas = estado.pendencias.filter((p) => !p.pago).sort((a, b) => a.venc.localeCompare(b.venc));
  const ul = $('lista-futuros');
  ul.replaceChildren();
  $('vazio-futuros').hidden = abertas.length > 0;
  let mesAtual = '';
  for (const p of abertas) {
    if (p.venc.slice(0, 7) !== mesAtual) {
      mesAtual = p.venc.slice(0, 7);
      ul.append(el('li', 'sep', MESES[Number(mesAtual.slice(5)) - 1] + ' de ' + mesAtual.slice(0, 4)));
    }
    const li = el('li', 'fut ' + situacao(p, hoje));
    const pagar = el('button', 'pagar', 'Pagar');
    pagar.type = 'button';
    pagar.addEventListener('click', () => pagarPendencia(p.id));
    const x = el('button', 'x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', 'Excluir');
    x.addEventListener('click', () => excluirPendencia(p.id));
    li.append(el('span', 'dia', dataBr(p.venc)), el('span', 'desc', p.desc + (p.cat ? ' · ' + p.cat : '')),
              el('span', 'val', brl(p.valor)), pagar, x);
    ul.append(li);
  }
  atualizarAlerta();
}

$('form-futuro').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const desc = $('f-desc').value.trim();
  const valor = parseValor($('f-valor').value);
  const venc = $('f-venc').value;
  const n = Math.min(120, Math.max(1, parseInt($('f-qtd').value, 10) || 1));
  if (!desc || !venc) return alert('Preencha a descrição e o primeiro vencimento.');
  if (valor === null || valor === 0) return alert('Valor inválido. Exemplo: 1234,56');
  const cat = normCat($('f-cat').value);
  const grupo = novoId();
  for (let i = 0; i < n; i++) {
    estado.pendencias.push({ id: novoId(), grupo, desc: n > 1 ? desc + ' (' + (i + 1) + '/' + n + ')' : desc,
                             valor, venc: somarMeses(venc, i), cat, pago: false });
  }
  if (!salvar()) return;
  $('f-desc').value = '';
  $('f-valor').value = '';
  $('f-cat').value = '';
  $('f-qtd').value = '1';
  atualizarListaCategorias();
  renderFuturos();
});

function pagarPendencia(id) {
  const p = estado.pendencias.find((x) => x.id === id);
  if (!p) return;
  if (!confirm('Marcar "' + p.desc + '" (' + brl(p.valor) + ') como pago hoje? Ele entra nas despesas de hoje.')) return;
  p.pago = true;
  estado.lancamentos.push({ id: novoId(), data: dataHoje(), desc: p.desc, tipo: 'out', valor: p.valor, cat: p.cat || '' });
  salvar();
  renderFuturos();
}

function excluirPendencia(id) {
  const p = estado.pendencias.find((x) => x.id === id);
  if (!p) return;
  if (!confirm('Excluir "' + p.desc + '"?')) return;
  const proximas = estado.pendencias.filter((x) => x.grupo === p.grupo && !x.pago && x.venc > p.venc);
  let ids = [id];
  if (proximas.length && confirm('Excluir também as ' + proximas.length + ' próximas parcelas desta série?')) {
    ids = ids.concat(proximas.map((x) => x.id));
  }
  estado.pendencias = estado.pendencias.filter((x) => !ids.includes(x.id));
  salvar();
  renderFuturos();
}

/* Faixa de aviso no topo + número na aba "Futuros" */
function atualizarAlerta() {
  const hoje = dataHoje();
  const abertas = estado.pendencias.filter((p) => !p.pago);
  const nVenc = abertas.filter((p) => p.venc < hoje).length;
  const nHoje = abertas.filter((p) => p.venc === hoje).length;
  const nProx = abertas.filter((p) => p.venc > hoje && p.venc <= somaDias(hoje, 3)).length;
  const partes = [];
  if (nVenc) partes.push(nVenc + (nVenc === 1 ? ' conta vencida' : ' contas vencidas'));
  if (nHoje) partes.push(nHoje + (nHoje === 1 ? ' vence hoje' : ' vencem hoje'));
  if (nProx) partes.push(nProx + (nProx === 1 ? ' vence nos próximos 3 dias' : ' vencem nos próximos 3 dias'));
  const a = $('alerta');
  a.hidden = partes.length === 0;
  a.textContent = '⚠ ' + partes.join(' · ');
  a.className = nVenc ? 'vencida' : nHoje ? 'hoje' : 'aberta';
  $('nav-futuros').textContent = (nVenc + nHoje) ? 'Futuros (' + (nVenc + nHoje) + ')' : 'Futuros';
}

/* ----- Tela: Ajustes ----- */
function renderAjustes() {
  $('saldo-ini').value = (estado.saldoInicial / 100).toFixed(2).replace('.', ',');
  const n = estado.lancamentos.length;
  $('contagem').textContent = n + (n === 1 ? ' lançamento guardado neste aparelho.' : ' lançamentos guardados neste aparelho.');
}

function baixar(arquivo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(arquivo);
  a.download = arquivo.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function exportar() {
  const enxuto = {
    saldoInicial: estado.saldoInicial,
    lancamentos: estado.lancamentos.map(({ data, desc, tipo, valor, cat }) => ({ data, desc, tipo, valor, cat })),
    pendencias: estado.pendencias
  };
  const arquivo = new File([JSON.stringify(enxuto)], 'backup-financeiro-' + dataHoje() + '.json', { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
    navigator.share({ files: [arquivo], title: 'Backup financeiro' }).catch(() => {});
  } else {
    baixar(arquivo);
  }
}

function exportarCSV() {
  const linhas = ['Data;Tipo;Descrição;Valor'];
  [...estado.lancamentos]
    .sort((a, b) => a.data.localeCompare(b.data))
    .forEach((l) => {
      linhas.push([
        l.data.split('-').reverse().join('/'),
        l.tipo === 'in' ? 'Entrada' : 'Despesa',
        '"' + l.desc.replace(/"/g, '""') + '"',
        (l.valor / 100).toFixed(2).replace('.', ',')
      ].join(';'));
    });
  baixar(new File(['\uFEFF' + linhas.join('\r\n')], 'lancamentos-' + dataHoje() + '.csv', { type: 'text/csv' }));
}

function importar(arquivo) {
  const leitor = new FileReader();
  leitor.onload = () => {
    try {
      const d = JSON.parse(leitor.result);
      if (!d || !Array.isArray(d.lancamentos)) throw new Error('arquivo inválido');
      const lista = d.lancamentos.map((l) => {
        const ok = /^\d{4}-\d{2}-\d{2}$/.test(l.data) && (l.tipo === 'in' || l.tipo === 'out') &&
                   Number.isInteger(l.valor) && l.valor > 0;
        if (!ok) throw new Error('lançamento inválido: ' + JSON.stringify(l));
        return { id: novoId(), data: l.data, desc: String(l.desc || '').slice(0, 80), tipo: l.tipo, valor: l.valor, cat: normCat(l.cat) };
      });
      const ini = Number.isInteger(d.saldoInicial) ? d.saldoInicial : 0;
      const pend = (Array.isArray(d.pendencias) ? d.pendencias : [])
        .filter((p) => p && /^\d{4}-\d{2}-\d{2}$/.test(p.venc) && Number.isInteger(p.valor) && p.valor > 0)
        .map((p) => ({ id: novoId(), grupo: String(p.grupo || novoId()), desc: String(p.desc || '').slice(0, 80),
                       valor: p.valor, venc: p.venc, cat: normCat(p.cat), pago: !!p.pago }));
      if (!confirm('Importar ' + lista.length + ' lançamentos e ' + pend.length + ' gastos futuros? Isso SUBSTITUI os dados atuais deste aparelho.')) return;
      estado = { saldoInicial: ini, lancamentos: lista, pendencias: pend };
      salvar();
      atualizarListaCategorias();
      atualizarAlerta();
      renderAjustes();
      alert('Importação concluída!');
    } catch (e) {
      alert('Não foi possível importar: ' + e.message);
    }
  };
  leitor.readAsText(arquivo);
}

/* ===== Ligações dos botões ===== */
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => mostrarTela(b.dataset.tela)));
$('mes-ant').addEventListener('click', () => mudarMes(-1));
$('mes-prox').addEventListener('click', () => mudarMes(1));
$('ano-ant').addEventListener('click', () => { anoResumo--; renderResumo(); });
$('ano-prox').addEventListener('click', () => { anoResumo++; renderResumo(); });
$('salvar-saldo').addEventListener('click', () => {
  const v = parseValor($('saldo-ini').value);
  if (v === null) return alert('Valor inválido. Exemplo: 1234,56');
  estado.saldoInicial = v;
  if (salvar()) alert('Saldo inicial salvo!');
});
$('exportar').addEventListener('click', exportar);
if ($('exportar-csv')) $('exportar-csv').addEventListener('click', exportarCSV);   // só funciona se o botão existir no index.html
$('importar').addEventListener('change', (ev) => {
  if (ev.target.files[0]) importar(ev.target.files[0]);
  ev.target.value = '';
});
/* Filtro da lista do mês: usado pelos botões (Todos/Entradas/Despesas) e pelos cartões Entradas/Saídas */
function definirFiltro(valor) {
  filtro = valor;
  document.querySelectorAll('.filtros button').forEach((x) => x.classList.toggle('ativa', x.dataset.filtro === filtro));
  document.querySelectorAll('.cartao[data-filtro]').forEach((c) => c.classList.toggle('selecionado', c.dataset.filtro === filtro));
  renderMes();
}

document.querySelectorAll('.filtros button').forEach((b) => {
  b.addEventListener('click', () => definirFiltro(b.dataset.filtro));
});

// Tocar no cartão Entradas ou Saídas filtra a lista; tocar de novo volta para Todos
document.querySelectorAll('.cartao[data-filtro]').forEach((c) => {
  const acionar = () => {
    definirFiltro(filtro === c.dataset.filtro ? 'todos' : c.dataset.filtro);
    document.querySelector('.filtros').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  c.addEventListener('click', acionar);
  c.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); acionar(); }
  });
});
window.addEventListener('resize', () => { if (telaAtual === 'resumo') renderResumo(); });
function ajustarCampoCat() { $('campo-cat').hidden = document.querySelector('input[name="tipo"]:checked').value !== 'out'; }
document.querySelectorAll('input[name="tipo"]').forEach((r) => r.addEventListener('change', ajustarCampoCat));
$('alerta').addEventListener('click', () => mostrarTela('futuros'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizarAlerta(); });

/* ===== Início ===== */
$('data').value = dataHoje();
$('f-venc').value = dataHoje();
mostrarTela('lancar');
atualizarListaCategorias();
ajustarCampoCat();
atualizarAlerta();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* sem modo offline, o app segue funcionando */ });
}

/* ===== Botão de instalar ===== */
let promptInstalar = null;
const jaInstalado = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
let marcadoInstalado = false;
try { marcadoInstalado = localStorage.getItem('fismo.instalado') === '1'; } catch (e) { /* ignora */ }

// Android (Chrome): mostra o botão quando o app puder ser instalado
window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault();
  promptInstalar = ev;
  if (!jaInstalado && !marcadoInstalado) $('instalar').hidden = false;
});

$('instalar').addEventListener('click', async () => {
  if (!promptInstalar) return;
  promptInstalar.prompt();
  await promptInstalar.userChoice;
  promptInstalar = null;
  $('instalar').hidden = true;
});

window.addEventListener('appinstalled', () => {
  try { localStorage.setItem('fismo.instalado', '1'); } catch (e) { /* ignora */ }
  $('instalar').hidden = true;
});

// iPhone: não existe botão automático, então mostra a instrução
if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !jaInstalado) {
  const ajuda = $('ajuda-instalar');
  ajuda.textContent = 'Para instalar: toque em Compartilhar e depois em Adicionar à Tela de Início.';
  ajuda.hidden = false;
}
