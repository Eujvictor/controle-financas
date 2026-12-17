/* ==========================================================
   CONTROLE DE FINANÇAS — SCRIPT
   Parte 1: NÚCLEO (dados, cálculos e regras; sem interface)
   Parte 2: INTERFACE (telas, menu, tema, PDF)
   Toda a interface lê e grava só pelo núcleo: uma única base.
   ========================================================== */

// ===== NÚCLEO =====
const CF = (function () {
  'use strict';
  const CHAVE = 'controle_financas_sobremesas';
  const VERSAO = 4;
  const N_CORES = 6; // cores de produto validadas; acima disso, cinza (o nome sempre aparece junto)
  const NOME_SISTEMA = 'Controle de Finanças e Sobremesas';
  /** Motivos de abatimento em dinheiro (descontam do TOTAL a receber). */
  const MOTIVOS_VALOR = { desconto: 'Desconto concedido', diferenca: 'Diferença de preço', outros: 'Outros' };
  const MOTIVOS_PERDA = { perdido: 'Produto perdido', danificado: 'Produto danificado', estragado: 'Produto estragado', vencido: 'Produto vencido', acidente: 'Queda ou acidente', producao: 'Problema na produção', outros: 'Outros' };

  /** Logo (cupcake). Cores fixas da marca e formas simples, para ficar nítida até em 20px. */
  const LOGO_SVG = '<svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Logo: cupcake">'
    + '<g stroke="none">'
    + '<circle cx="32" cy="32" r="31" fill="#15803d"/>'
    + '<path d="M18.5 38h27l-3.4 15.3a2.4 2.4 0 0 1-2.3 1.9H24.2a2.4 2.4 0 0 1-2.3-1.9z" fill="#f2b84b"/>'
    + '<path d="M26 40.5l1 12.5M32 40.5v12.5M38 40.5l-1 12.5" stroke="#c98a1a" stroke-width="2" stroke-linecap="round" fill="none"/>'
    + '<path d="M14.5 37c0-4.4 3.6-8 8-8h19c4.4 0 8 3.6 8 8 0 1.1-.9 2-2 2h-31c-1.1 0-2-.9-2-2z" fill="#fde4ec"/>'
    + '<path d="M18.5 30c0-4.1 3.4-7.5 7.5-7.5h12c4.1 0 7.5 3.4 7.5 7.5z" fill="#f6a9c1"/>'
    + '<path d="M24 23c0-4.4 3.6-8 8-8s8 3.6 8 8z" fill="#fde4ec"/>'
    + '<path d="M32.6 11.2c.4-2.4 1.9-4 4.1-4.6" stroke="#0b3d1f" stroke-width="1.8" stroke-linecap="round" fill="none"/>'
    + '<circle cx="32" cy="13.4" r="3.8" fill="#e11d48"/>'
    + '<circle cx="30.8" cy="12.2" r="1.1" fill="#ffffff" opacity=".7"/>'
    + '</g></svg>';

  /* ---------- utilidades ---------- */
  const r2 = (n) => { n = Number(n) || 0; return Math.round(n * 100 + (n >= 0 ? 1e-7 : -1e-7)) / 100; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const agoraISO = () => new Date().toISOString();
  class ErroValidacao extends Error {}
  const erro = (m) => { throw new ErroValidacao(m); };

  /** Converte "1.234,56", "12,5", "R$ 15" ou número em Number. Vazio => NaN. */
  function num(v) {
    if (typeof v === 'number') return v;
    let s = String(v == null ? '' : v).replace(/R\$|\s/g, '');
    if (!s) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    return /^-?\d*\.?\d+$/.test(s) ? parseFloat(s) : NaN;
  }
  const opcional = (v) => (v === '' || v == null ? 0 : num(v));

  const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const moeda = (v) => fmtBRL.format(r2(v)).replace(/ /g, ' ');
  const pct = (v) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- datas (sempre 'AAAA-MM-DD', em UTC para não sofrer com fuso) ---------- */
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const DIAS = ['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'];
  const D = {
    valida: (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && D.fmt(D.parse(s)) === s,
    parse: (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); },
    fmt: (dt) => dt.toISOString().slice(0, 10),
    add: (s, n) => D.fmt(new Date(D.parse(s).getTime() + n * 864e5)),
    hoje: () => { const t = new Date(); return D.fmt(new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()))); },
    dow: (s) => (D.parse(s).getUTCDay() + 6) % 7, // 0 = segunda ... 6 = domingo
    inicioSemana: (s) => D.add(s, -D.dow(s)),
    semana: (s) => { const i = D.inicioSemana(s); return { ini: i, fim: D.add(i, 6) }; },
    mes: (ym) => { const [y, m] = ym.split('-').map(Number); return { ini: ym + '-01', fim: D.fmt(new Date(Date.UTC(y, m, 0))) }; },
    addMes: (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return D.fmt(d).slice(0, 7); },
    br: (s) => s.split('-').reverse().join('/'),
    curta: (s) => s.slice(8, 10) + '/' + s.slice(5, 7),
    diaSemana: (s) => DIAS[D.dow(s)],
    diaSemanaCap: (s) => { const n = DIAS[D.dow(s)]; return n.charAt(0).toUpperCase() + n.slice(1); },
    nomeMes: (ym) => { const [y, m] = ym.split('-').map(Number); return MESES[m - 1] + ' de ' + y; },
  };

  /* ---------- estrutura e migração ---------- */
  function novaBase() {
    return { versao: VERSAO, criadoEm: agoraISO(), produtos: [], vendas: [], pedidos: [], consumos: [], perdas: [], estoque: [], abatValor: [], diarias: [], pessoal: [], config: { tema: 'escuro' } };
  }
  const int = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n) : 0; };

  /** Normaliza uma base carregada (de versões anteriores ou de backup) sem descartar dados. */
  function migrar(b) {
    if (!b || typeof b !== 'object') return novaBase();
    const arr = (x) => (Array.isArray(x) ? x : []);
    b.produtos = arr(b.produtos); b.vendas = arr(b.vendas); b.diarias = arr(b.diarias); b.pessoal = arr(b.pessoal);
    b.config = b.config && typeof b.config === 'object' ? b.config : {};
    if (b.config.tema !== 'claro' && b.config.tema !== 'escuro') b.config.tema = 'escuro';
    b.produtos.forEach((p, i) => {
      p.preco = r2(p.preco); p.custo = r2(p.custo);
      if (typeof p.ativo !== 'boolean') p.ativo = true;
      if (typeof p.corIdx !== 'number') p.corIdx = i;
      if (typeof p.ordem !== 'number') p.ordem = p.corIdx; // v1 usava corIdx como ordem de cadastro
      if (!p.criadoEm) p.criadoEm = agoraISO();
      // v3: ofertas por quantidade (lista vazia = produto sem oferta)
      p.ofertas = arr(p.ofertas).filter((o) => o && typeof o === 'object');
      p.ofertas.forEach((o) => { o.qtd = int(o.qtd); o.preco = r2(o.preco); if (typeof o.ativo !== 'boolean') o.ativo = true; if (!o.id) o.id = uid(); });
    });
    // v3: novas coleções. Nada das versões anteriores é alterado.
    b.pedidos = arr(b.pedidos); b.consumos = arr(b.consumos); b.perdas = arr(b.perdas); b.estoque = arr(b.estoque);
    b.abatValor = arr(b.abatValor); // v4: abatimentos em dinheiro do fechamento
    b.abatValor.forEach((x) => { x.valor = r2(x.valor); x.obs = String(x.obs || ''); });
    b.pedidos.forEach((p) => {
      p.itens = arr(p.itens); p.cliente = String(p.cliente || ''); p.obs = String(p.obs || '');
      p.itens.forEach((it) => {
        it.qtd = int(it.qtd); it.preco = r2(it.preco); it.custo = r2(it.custo);
        it.desconto = r2(it.desconto); it.taxa = r2(it.taxa); it.descOferta = r2(it.descOferta);
        it.descManual = it.descManual == null ? r2(it.desconto - it.descOferta) : r2(it.descManual);
        it.ofertaTexto = String(it.ofertaTexto || '');
        if (!['nenhum', 'valor', 'percentual'].includes(it.descTipo)) it.descTipo = it.descManual ? 'valor' : 'nenhum';
        if (it.descInformado == null) it.descInformado = it.descTipo === 'valor' ? it.descManual : 0;
      });
    });
    b.pedidos.sort((a, c) => a.data.localeCompare(c.data) || String(a.criadoEm).localeCompare(String(c.criadoEm)));
    [b.consumos, b.perdas].forEach((l) => l.forEach((x) => { x.qtd = int(x.qtd); x.custo = r2(x.custo); x.obs = String(x.obs || ''); }));
    b.estoque.forEach((m) => { m.qtd = int(m.qtd); if (m.tipo !== 'ajuste') m.tipo = 'producao'; });
    // v1 -> v2: a paleta passou de 8 para 6 cores (sem violeta). Reatribui só a COR, nunca dados.
    const usadas = new Set();
    [...b.produtos].sort((a, c) => a.ordem - c.ordem).forEach((p) => {
      if (!p.ativo) return;
      if (p.corIdx >= N_CORES || usadas.has(p.corIdx)) { let k = 0; while (usadas.has(k)) k++; p.corIdx = k < N_CORES ? k : N_CORES; }
      if (p.corIdx < N_CORES) usadas.add(p.corIdx);
    });
    b.vendas.forEach((v) => {
      v.itens = arr(v.itens);
      v.itens.forEach((it) => {
        it.qtd = Number(it.qtd) || 0; it.preco = r2(it.preco); it.custo = r2(it.custo);
        it.desconto = r2(it.desconto); it.taxa = r2(it.taxa);
        if (!['nenhum', 'valor', 'percentual'].includes(it.descTipo)) it.descTipo = it.desconto ? 'valor' : 'nenhum';
        if (it.descInformado == null) it.descInformado = it.descTipo === 'valor' ? it.desconto : 0;
      });
    });
    b.vendas.sort((a, c) => a.data.localeCompare(c.data));
    b.versao = VERSAO;
    return b;
  }

  /* ---------- cálculos puros ---------- */
  const ZERO = () => ({ qtd: 0, bruto: 0, desc: 0, taxa: 0, liq: 0, custo: 0, lucro: 0 });
  const CAMPOS = ['qtd', 'bruto', 'desc', 'taxa', 'liq', 'custo', 'lucro'];
  function somar(a, c) { CAMPOS.forEach((k) => (a[k] = r2(a[k] + c[k]))); return a; }

  /** Indicadores de um item, sempre com os valores copiados no momento da venda. */
  function calcItem(it) {
    const bruto = r2(it.qtd * it.preco);
    const custo = r2(it.qtd * it.custo);
    const desc = r2(it.desconto || 0);
    const taxa = r2(it.taxa || 0);
    const liq = r2(bruto - desc - taxa);
    return { qtd: it.qtd, bruto, desc, taxa, liq, custo, lucro: r2(liq - custo) };
  }

  /**
   * Valida e calcula uma linha do registro. Lança ErroValidacao com mensagem para o usuário.
   * 'oferta' (opcional) = { desc, texto }: desconto automático da oferta por quantidade.
   * O desconto manual em % incide sobre o valor JÁ com a oferta, para nunca descontar duas vezes.
   */
  function calcLinha(snap, l, oferta) {
    const nome = snap.nome;
    const qtd = opcional(l.qtd);
    if (isNaN(qtd) || qtd < 0 || !Number.isInteger(qtd)) erro(`Quantidade inválida para "${nome}": use um número inteiro igual ou maior que zero.`);
    const bruto = r2(qtd * snap.preco);
    const descOferta = oferta && qtd > 0 ? r2(Math.min(Math.max(Number(oferta.desc) || 0, 0), bruto)) : 0;
    const base = r2(bruto - descOferta);
    let descTipo = ['valor', 'percentual'].includes(l.descTipo) ? l.descTipo : 'nenhum';
    const descInformado = descTipo === 'nenhum' ? 0 : opcional(l.descValor);
    if (isNaN(descInformado) || descInformado < 0) erro(`Desconto inválido para "${nome}".`);
    let descManual = 0;
    if (descTipo === 'percentual') {
      if (descInformado > 100) erro(`O desconto de "${nome}" não pode passar de 100%.`);
      descManual = r2(base * descInformado / 100);
    } else if (descTipo === 'valor') {
      descManual = r2(descInformado);
    }
    if (descManual > base) erro(descOferta > 0
      ? `O desconto extra de "${nome}" (${moeda(descManual)}) é maior que o valor com a oferta (${moeda(base)}).`
      : `O desconto de "${nome}" (${moeda(descManual)}) é maior que o faturamento bruto do item (${moeda(bruto)}).`);
    const desconto = r2(descOferta + descManual);
    const taxa = opcional(l.taxa);
    if (isNaN(taxa) || taxa < 0) erro(`Taxa inválida para "${nome}".`);
    if (r2(desconto + taxa) > bruto) erro(`Desconto + taxa de "${nome}" (${moeda(desconto + taxa)}) passam do faturamento bruto do item (${moeda(bruto)}).`);
    if (descInformado === 0) descTipo = 'nenhum';
    const r = { qtd, descTipo, descInformado: r2(descInformado), desconto, taxa: r2(taxa) };
    if (oferta) Object.assign(r, { descOferta, descManual, ofertaTexto: descOferta > 0 ? String(oferta.texto || '') : '' });
    return r;
  }

  /**
   * Melhor preço para 'qtd' unidades combinando as ofertas ativas (ex.: 5 = 3 + 2) e unidades avulsas.
   * Retorna null quando nenhuma combinação sai mais barata que o preço normal.
   */
  function melhorOferta(preco, ofertas, qtd) {
    qtd = Number(qtd);
    if (!Number.isInteger(qtd) || qtd <= 0 || qtd > 5000) return null;
    const ativas = (ofertas || []).filter((o) => o && o.ativo !== false && Number.isInteger(o.qtd) && o.qtd >= 1 && o.qtd <= qtd && o.preco > 0);
    if (!ativas.length) return null;
    const custo = [0], escolha = [null];
    for (let n = 1; n <= qtd; n++) {
      let melhor = r2(custo[n - 1] + preco), esc = null;
      for (const o of ativas) if (o.qtd <= n) { const c = r2(custo[n - o.qtd] + o.preco); if (c < melhor - 1e-9) { melhor = c; esc = o; } }
      custo[n] = melhor; escolha[n] = esc;
    }
    const normal = r2(qtd * preco);
    if (custo[qtd] >= normal) return null;
    const usos = new Map(); let avulsas = 0;
    for (let n = qtd; n > 0;) { const o = escolha[n]; if (o) { usos.set(o, (usos.get(o) || 0) + 1); n -= o.qtd; } else { avulsas++; n--; } }
    const partes = [...usos].sort((a, c) => c[0].qtd - a[0].qtd).map(([o, k]) => `${k > 1 ? k + '× ' : ''}${o.qtd} por ${moeda(o.preco)}`);
    if (avulsas) partes.push(`${avulsas} avulsa${avulsas > 1 ? 's' : ''} a ${moeda(preco)}`);
    return { total: custo[qtd], desc: r2(normal - custo[qtd]), texto: partes.join(' + ') };
  }
  /** Oferta de uma linha: ao editar uma venda sem mudar a quantidade, mantém a oferta gravada na época. */
  function ofertaDaLinha(preco, ofertas, fixa, qtd) {
    const q = opcional(qtd);
    if (fixa && fixa.qtd === q) return { desc: r2(fixa.desc), texto: fixa.texto || '' };
    return melhorOferta(preco, ofertas, q) || { desc: 0, texto: '' };
  }

  /** Agrupa itens por produto. Usa sempre os nomes/preços copiados na venda. */
  function agregar(itens, ordemProduto) {
    const mapa = new Map();
    for (const it of itens) {
      let g = mapa.get(it.produtoId);
      if (!g) { g = Object.assign({ produtoId: it.produtoId, nomes: [], precos: [] }, ZERO()); mapa.set(it.produtoId, g); }
      if (!g.nomes.includes(it.nome)) g.nomes.push(it.nome);
      if (!g.precos.includes(it.preco)) g.precos.push(it.preco);
      somar(g, calcItem(it));
    }
    const ordem = ordemProduto || (() => 0);
    const porProduto = [...mapa.values()]
      .map((g) => Object.assign(g, { nome: g.nomes.join(' / ') }))
      .sort((a, c) => ordem(a.produtoId) - ordem(c.produtoId) || a.nome.localeCompare(c.nome));
    const total = porProduto.reduce((acc, g) => somar(acc, g), ZERO());
    return { porProduto, total };
  }

  function destaques(porProduto, total) {
    const max = (k) => porProduto.reduce((m, p) => (!m || p[k] > m[k] ? p : m), null);
    return {
      maisVendido: max('qtd'),
      maisFaturou: max('bruto'),
      maiorLucro: max('lucro'),
      participacao: porProduto.map((p) => ({ produtoId: p.produtoId, nome: p.nome, bruto: p.bruto, pct: total.bruto > 0 ? (p.bruto / total.bruto) * 100 : 0 })),
    };
  }

  const faixaPrecos = (precos) => {
    const s = [...precos].sort((a, b) => a - b);
    return s.length <= 1 ? moeda(s[0] || 0) : moeda(s[0]) + ' a ' + moeda(s[s.length - 1]);
  };

  /* ---------- leitura de abatimento escrito em texto (só SUGERE; nunca grava sozinho) ---------- */
  const NUMEROS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12 };
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const NOMES_ABAT = { consumo: 'Consumo próprio', perdido: 'Produto perdido', danificado: 'Produto danificado', outros: 'Outros' };
  /**
   * Interpreta frases como "Comi 1 bolo", "Perdi 2 bolos porque caíram", "Dei R$ 5,00 de desconto"
   * ou "Vendi 1 bolo por R$ 13". Usa regras simples (sem inteligência artificial).
   * Retorna uma SUGESTÃO { tipo: 'quantidade'|'valor', ... , explicacao } ou { erro }.
   */
  function interpretarAbatimento(texto, produtos) {
    const t = semAcento(texto).replace(/\s+/g, ' ').trim();
    if (!t) return { erro: 'Escreva o que aconteceu. Exemplo: "Comi 1 bolo".' };
    const lista = produtos || [];
    let prod = lista.find((p) => t.includes(semAcento(p.nome))) || null;
    if (!prod) {
      const comuns = ['bolo', 'bolos', 'pote', 'potes', 'com', 'de', 'do', 'da'];
      const palavras = t.split(/[^a-z0-9]+/);
      const cita = (w) => { const raiz = w.length > 4 ? w.slice(0, -1) : w; return palavras.some((x) => x.startsWith(raiz)); }; // aceita plural: pudim/pudins
      const cands = lista.filter((p) => semAcento(p.nome).split(/\s+/).filter((w) => w.length >= 4 && !comuns.includes(w)).some(cita));
      if (cands.length === 1) prod = cands[0];
    }
    if (!prod && lista.length === 1) prod = lista[0];
    const mDin = t.match(/r\$\s*(\d+(?:[.,]\d{1,2})?)/) || t.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:reais|real)\b/);
    const resto = mDin ? t.replace(mDin[0], ' ') : t;
    const mQ = resto.match(/\b(\d+)\b/), mQe = resto.match(new RegExp('\\b(' + Object.keys(NUMEROS).join('|') + ')\\b'));
    const qtd = mQ ? parseInt(mQ[1], 10) : mQe ? NUMEROS[mQe[1]] : null;
    if (qtd !== null && qtd < 1) return { erro: 'A quantidade precisa ser 1 ou mais.' };
    // "vendi 1 bolo por R$ 13": diferença entre o preço normal e o valor recebido
    if (mDin && /\bvend/.test(t) && /\bpor\b/.test(t)) {
      const recebido = num(mDin[1]), q = qtd || 1;
      if (!prod) return { erro: 'Diga qual produto foi vendido mais barato (escreva o nome dele) ou use os campos abaixo.' };
      const normal = r2(q * prod.preco), dif = r2(normal - recebido);
      if (dif <= 0) return { erro: `${q} × ${prod.nome} por ${moeda(recebido)} não é abaixo do preço normal (${moeda(normal)}).` };
      return { tipo: 'valor', motivo: 'diferenca', valor: dif, explicacao: `Diferença de preço: ${q} × ${prod.nome} custaria ${moeda(normal)} e foi vendido por ${moeda(recebido)}. Abatimento de ${moeda(dif)}.` };
    }
    if (mDin) {
      const valor = num(mDin[1]);
      if (!(valor > 0)) return { erro: 'Valor inválido.' };
      const motivo = /diferen/.test(t) ? 'diferenca' : /descont|abati/.test(t) ? 'desconto' : 'outros';
      return { tipo: 'valor', motivo, valor: r2(valor), explicacao: `${MOTIVOS_VALOR[motivo]}: ${moeda(valor)} a menos no total.` };
    }
    let motivo = null;
    if (/\b(comi|comemos|comeu|comeram|consumi|consumimos|provei|experimentei)\b/.test(t)) motivo = 'consumo';
    else if (/danific|amass|quebr|estrag|derret|rachou/.test(t)) motivo = 'danificado';
    else if (/\b(perdi|perdemos|perdeu|perdido|perdidos|perdida|perdidas|caiu|cairam|caido|caidos|sumiu|sumiram|venceu|venceram|vencido|vencidos)\b/.test(t)) motivo = 'perdido';
    else if (/\b(dei|doei|usei|utilizei|presente|presenteei|amostra|brinde|troquei)\b/.test(t)) motivo = 'outros';
    if (!motivo) return { erro: 'Não entendi a frase. Use, por exemplo: "Comi 1 bolo", "Perdi 2 bolos porque caíram" ou "Dei R$ 5,00 de desconto". Ou preencha os campos.' };
    const q = qtd || 1;
    if (!prod) return { tipo: 'quantidade', motivo, qtd: q, produtoId: null, precisaProduto: true, explicacao: `${NOMES_ABAT[motivo]}: ${q} unidade(s). Escolha o produto para calcular o valor.` };
    return { tipo: 'quantidade', motivo, qtd: q, produtoId: prod.id, valor: r2(q * prod.preco), explicacao: `${NOMES_ABAT[motivo]}: ${q} × ${prod.nome} (${moeda(prod.preco)} cada). ${moeda(q * prod.preco)} a menos no total.` };
  }

  /* ---------- loja (base única persistente) ---------- */
  function criarLoja(storage) {
    let b = carregar();

    function carregar() {
      let raw = null;
      try { raw = storage.getItem(CHAVE); } catch (e) { /* armazenamento indisponível */ }
      if (!raw) return novaBase();
      try { return migrar(JSON.parse(raw)); }
      catch (e) {
        try { storage.setItem(CHAVE + '_corrompido_' + Date.now(), raw); } catch (e2) {}
        return novaBase();
      }
    }
    function salvar() {
      try { storage.setItem(CHAVE, JSON.stringify(b)); }
      catch (e) { erro('Não foi possível salvar os dados no navegador (armazenamento cheio ou bloqueado). Faça um backup em "Dados e backup".'); }
    }

    /* ----- configurações (tema, menu) ----- */
    const config = (k) => b.config[k];
    function definirConfig(k, v) { b.config[k] = v; salvar(); }

    /* ----- produtos ----- */
    const produto = (id) => b.produtos.find((p) => p.id === id) || null;
    const ordemProduto = (id) => { const p = produto(id); return p ? p.ordem : 9999; };
    const corProduto = (id) => { const p = produto(id); return p && p.corIdx < N_CORES ? `var(--p${p.corIdx})` : 'var(--p-extra)'; };
    const produtos = () => [...b.produtos].sort((a, c) => a.ordem - c.ordem);
    const ativos = () => produtos().filter((p) => p.ativo);
    /** Todos os itens vendidos (registros antigos por dia + vendas por cliente), com a data. */
    const todosItens = () => b.vendas.flatMap((v) => v.itens.map((i) => Object.assign({ data: v.data }, i)))
      .concat(b.pedidos.flatMap((p) => p.itens.map((i) => Object.assign({ data: p.data, pedidoId: p.id }, i))));
    const itensDoProduto = (id) => todosItens().filter((i) => i.produtoId === id);
    const temVendas = (id) => itensDoProduto(id).length > 0;
    const qtdVendida = (id) => itensDoProduto(id).reduce((s, i) => s + i.qtd, 0);
    /** Menor cor livre entre os produtos ATIVOS (o usuário vende no máximo ~5 ao mesmo tempo). */
    function corLivre(ignorarId) {
      const usadas = new Set(b.produtos.filter((p) => p.ativo && p.id !== ignorarId).map((p) => p.corIdx));
      let k = 0; while (usadas.has(k)) k++;
      return k < N_CORES ? k : N_CORES;
    }

    function validarProduto(d, idIgnorar) {
      const nome = String(d.nome || '').trim().replace(/\s+/g, ' ');
      if (!nome) erro('Informe o nome da sobremesa.');
      if (nome.length > 60) erro('O nome pode ter no máximo 60 caracteres.');
      if (b.produtos.some((p) => p.id !== idIgnorar && p.nome.toLowerCase() === nome.toLowerCase())) erro(`Já existe um produto chamado "${nome}".`);
      const preco = num(d.preco), custo = num(d.custo);
      if (isNaN(preco) || preco <= 0) erro('Informe um preço de venda maior que zero.');
      if (isNaN(custo) || custo < 0) erro('Informe um custo de produção igual ou maior que zero.');
      return { nome, preco: r2(preco), custo: r2(custo) };
    }
    function criarProduto(d) {
      const v = validarProduto(d);
      const ordem = b.produtos.reduce((m, p) => Math.max(m, p.ordem + 1), 0);
      const p = Object.assign({ id: uid() }, v, { ativo: true, criadoEm: agoraISO(), atualizadoEm: agoraISO(), ordem, corIdx: corLivre(), ofertas: [] });
      b.produtos.push(p); salvar(); return p;
    }
    /** Altera só o cadastro. As vendas já registradas guardam cópias e não mudam. */
    function editarProduto(id, d) {
      const p = produto(id) || erro('Produto não encontrado.');
      Object.assign(p, validarProduto(d, id), { atualizadoEm: agoraISO() }); salvar(); return p;
    }
    function definirAtivo(id, ativo) {
      const p = produto(id) || erro('Produto não encontrado.');
      if (ativo && !p.ativo) {
        const emUso = b.produtos.some((x) => x.ativo && x.id !== id && x.corIdx === p.corIdx);
        if (p.corIdx >= N_CORES || emUso) p.corIdx = corLivre(id);
      }
      p.ativo = !!ativo; p.atualizadoEm = agoraISO(); salvar(); return p;
    }
    function excluirProduto(id) {
      const p = produto(id) || erro('Produto não encontrado.');
      if (temVendas(id)) erro(`"${p.nome}" tem vendas registradas e não pode ser excluído, porque isso apagaria o histórico. Use "Desativar": ele sai do registro de novas vendas e continua nos relatórios, no histórico e nos PDFs.`);
      if ([b.consumos, b.perdas, b.estoque].some((l) => l.some((x) => x.produtoId === id))) erro(`"${p.nome}" tem consumo próprio, perdas ou estoque registrados e não pode ser excluído. Use "Desativar".`);
      b.produtos = b.produtos.filter((x) => x.id !== id); salvar();
    }

    /* ----- ofertas e preços por quantidade (por produto) ----- */
    function validarOferta(p, d, idIgnorar) {
      const qtd = num(d.qtd), preco = num(d.preco);
      if (isNaN(qtd) || qtd < 1 || !Number.isInteger(qtd)) erro('Informe a quantidade da oferta: número inteiro de 1 para cima.');
      if (qtd > 999) erro('A quantidade da oferta pode ser no máximo 999.');
      if (isNaN(preco) || preco <= 0) erro('Informe o preço total da oferta, maior que zero.');
      if (r2(preco) > r2(qtd * p.preco)) erro(`O preço da oferta (${moeda(preco)}) é maior que o preço normal de ${qtd} unidade(s) (${moeda(qtd * p.preco)}). Uma oferta precisa custar igual ou menos.`);
      if (p.ofertas.some((o) => o.id !== idIgnorar && o.qtd === qtd)) erro(`"${p.nome}" já tem uma oferta para ${qtd} unidade(s). Edite a que já existe.`);
      return { qtd, preco: r2(preco) };
    }
    /** Cria ou edita uma oferta. Vendas já registradas guardam a oferta da época e não mudam. */
    function salvarOferta(produtoId, d, ofertaId) {
      const p = produto(produtoId) || erro('Produto não encontrado.');
      const v = validarOferta(p, d, ofertaId);
      let o = ofertaId ? p.ofertas.find((x) => x.id === ofertaId) : null;
      if (ofertaId && !o) erro('Oferta não encontrada.');
      if (o) Object.assign(o, v, { atualizadoEm: agoraISO() });
      else { o = Object.assign({ id: uid() }, v, { ativo: true, criadoEm: agoraISO() }); p.ofertas.push(o); }
      p.ofertas.sort((a, c) => a.qtd - c.qtd);
      salvar(); return o;
    }
    function definirOfertaAtiva(produtoId, ofertaId, ativo) {
      const p = produto(produtoId) || erro('Produto não encontrado.');
      const o = p.ofertas.find((x) => x.id === ofertaId) || erro('Oferta não encontrada.');
      o.ativo = !!ativo; o.atualizadoEm = agoraISO(); salvar(); return o;
    }
    function excluirOferta(produtoId, ofertaId) {
      const p = produto(produtoId) || erro('Produto não encontrado.');
      p.ofertas = p.ofertas.filter((x) => x.id !== ofertaId); salvar();
    }
    const ofertasAtivas = (produtoId) => { const p = produto(produtoId); return p ? p.ofertas.filter((o) => o.ativo).map((o) => ({ qtd: o.qtd, preco: o.preco, ativo: true })) : []; };
    const ofertaPara = (produtoId, qtd) => { const p = produto(produtoId); return p ? melhorOferta(p.preco, p.ofertas, qtd) : null; };

    /* ----- vendas (um registro por dia, com itens) ----- */
    const vendaDoDia = (data) => b.vendas.find((v) => v.data === data) || null;

    /** Linhas da tela de registro: produtos ativos + itens já gravados no dia (mesmo de produto desativado). */
    function linhasRegistro(data) {
      const venda = vendaDoDia(data);
      const porProd = new Map((venda ? venda.itens : []).map((i) => [i.produtoId, i]));
      const linhas = [];
      for (const p of ativos()) {
        linhas.push(linhaDe(p, porProd.get(p.id)));
        porProd.delete(p.id);
      }
      for (const it of porProd.values()) linhas.push(linhaDe(produto(it.produtoId), it));
      return linhas.sort((a, c) => ordemProduto(a.produtoId) - ordemProduto(c.produtoId));
    }
    function linhaDe(p, it) {
      if (it) return { produtoId: it.produtoId, nome: it.nome, preco: it.preco, custo: it.custo, ativo: !!(p && p.ativo), gravado: true, qtd: it.qtd, descTipo: it.descTipo, descInformado: it.descInformado, taxa: it.taxa, cadastroAtual: p ? { nome: p.nome, preco: p.preco, custo: p.custo } : null };
      return { produtoId: p.id, nome: p.nome, preco: p.preco, custo: p.custo, ativo: p.ativo, gravado: false, qtd: 0, descTipo: 'nenhum', descInformado: 0, taxa: 0 };
    }

    /**
     * Grava as vendas de um dia (substitui o registro do dia). Itens que já existiam
     * mantêm o nome/preço/custo copiados na época; itens novos copiam o cadastro atual.
     * Tudo é validado antes de gravar: ou grava tudo, ou nada.
     */
    function salvarDia(data, linhas) {
      if (!D.valida(data)) erro('Informe uma data válida.');
      const existente = vendaDoDia(data);
      const itens = [];
      const vistos = new Set();
      for (const l of linhas) {
        const anterior = existente ? existente.itens.find((i) => i.produtoId === l.produtoId) : null;
        const p = produto(l.produtoId);
        const snap = anterior ? { nome: anterior.nome, preco: anterior.preco, custo: anterior.custo } : p ? { nome: p.nome, preco: p.preco, custo: p.custo } : null;
        if (!snap) erro('Produto não encontrado.');
        const c = calcLinha(snap, l);
        if (c.qtd === 0) continue;
        if (vistos.has(l.produtoId)) erro(`"${snap.nome}" aparece duas vezes no mesmo dia.`);
        vistos.add(l.produtoId);
        if (!anterior && !p.ativo) erro(`"${p.nome}" está desativado e não pode receber novas vendas.`);
        itens.push({
          id: anterior ? anterior.id : uid(),
          produtoId: l.produtoId,
          nome: snap.nome, preco: snap.preco, custo: snap.custo,
          qtd: c.qtd, descTipo: c.descTipo, descInformado: c.descInformado, desconto: c.desconto, taxa: c.taxa,
          registradoEm: anterior ? anterior.registradoEm : agoraISO(),
        });
      }
      itens.sort((a, c) => ordemProduto(a.produtoId) - ordemProduto(c.produtoId));
      if (!itens.length) {
        if (existente) { b.vendas = b.vendas.filter((v) => v !== existente); salvar(); }
        return null;
      }
      let venda = existente;
      if (venda) { venda.itens = itens; venda.atualizadoEm = agoraISO(); }
      else { venda = { id: uid(), data, itens, criadoEm: agoraISO() }; b.vendas.push(venda); b.vendas.sort((a, c) => a.data.localeCompare(c.data)); }
      salvar(); return venda;
    }
    function excluirDia(data) {
      const antes = b.vendas.length;
      b.vendas = b.vendas.filter((v) => v.data !== data);
      if (b.vendas.length !== antes) salvar();
    }

    /* ----- vendas por cliente (cada compra é um registro; a oferta é aplicada por compra) ----- */
    const pedido = (id) => b.pedidos.find((x) => x.id === id) || null;
    /** Linhas do formulário de venda: produtos ativos + itens já gravados na venda que está sendo editada. */
    function linhasPedido(id) {
      const ped = id ? pedido(id) : null;
      const porProd = new Map((ped ? ped.itens : []).map((i) => [i.produtoId, i]));
      const linhas = [];
      const de = (p, it) => {
        const l = linhaDe(p, it);
        l.ofertas = p ? ofertasAtivas(p.id) : [];
        l.ofertaFixa = it ? { qtd: it.qtd, desc: it.descOferta || 0, texto: it.ofertaTexto || '' } : null;
        return l;
      };
      for (const p of ativos()) { linhas.push(de(p, porProd.get(p.id))); porProd.delete(p.id); }
      for (const it of porProd.values()) linhas.push(de(produto(it.produtoId), it));
      return linhas.sort((a, c) => ordemProduto(a.produtoId) - ordemProduto(c.produtoId));
    }
    /**
     * Grava (ou edita) a venda de um cliente. Itens já existentes mantêm nome/preço/custo da época;
     * a oferta é recalculada só se a quantidade mudar. Tudo é validado antes: ou grava tudo, ou nada.
     */
    function salvarPedido(d, linhas, id) {
      if (!D.valida(d.data)) erro('Informe uma data válida.');
      const existente = id ? pedido(id) : null;
      if (id && !existente) erro('Venda não encontrada.');
      const itens = [], vistos = new Set();
      for (const l of linhas) {
        const anterior = existente ? existente.itens.find((i) => i.produtoId === l.produtoId) : null;
        const p = produto(l.produtoId);
        const snap = anterior ? { nome: anterior.nome, preco: anterior.preco, custo: anterior.custo } : p ? { nome: p.nome, preco: p.preco, custo: p.custo } : null;
        if (!snap) erro('Produto não encontrado.');
        const fixa = anterior ? { qtd: anterior.qtd, desc: anterior.descOferta || 0, texto: anterior.ofertaTexto || '' } : null;
        const c = calcLinha(snap, l, ofertaDaLinha(snap.preco, p ? ofertasAtivas(p.id) : [], fixa, l.qtd));
        if (c.qtd === 0) continue;
        if (vistos.has(l.produtoId)) erro(`"${snap.nome}" aparece duas vezes na mesma venda.`);
        vistos.add(l.produtoId);
        if (!anterior && !p.ativo) erro(`"${p.nome}" está desativado e não pode receber novas vendas.`);
        itens.push({
          id: anterior ? anterior.id : uid(), produtoId: l.produtoId,
          nome: snap.nome, preco: snap.preco, custo: snap.custo, qtd: c.qtd,
          descOferta: c.descOferta, ofertaTexto: c.ofertaTexto, descTipo: c.descTipo, descInformado: c.descInformado, descManual: c.descManual,
          desconto: c.desconto, taxa: c.taxa, registradoEm: anterior ? anterior.registradoEm : agoraISO(),
        });
      }
      if (!itens.length) erro('Informe a quantidade de pelo menos um produto.');
      itens.sort((a, c) => ordemProduto(a.produtoId) - ordemProduto(c.produtoId));
      const dados = { data: d.data, cliente: String(d.cliente || '').trim().slice(0, 60), obs: String(d.obs || '').trim().slice(0, 200), itens };
      let ped = existente;
      if (ped) Object.assign(ped, dados, { atualizadoEm: agoraISO() });
      else { ped = Object.assign({ id: uid() }, dados, { criadoEm: agoraISO() }); b.pedidos.push(ped); }
      b.pedidos.sort((a, c) => a.data.localeCompare(c.data) || String(a.criadoEm).localeCompare(String(c.criadoEm)));
      salvar(); return ped;
    }
    function excluirPedido(id) { const antes = b.pedidos.length; b.pedidos = b.pedidos.filter((x) => x.id !== id); if (b.pedidos.length !== antes) salvar(); }
    /** Registros de venda de um dia: o registro antigo "total do dia" (se houver) e as vendas por cliente. */
    function registrosDoDia(data) {
      const regs = [];
      const v = vendaDoDia(data);
      if (v) regs.push({ tipo: 'dia', id: v.id, data, itens: v.itens, criadoEm: v.criadoEm || '' });
      b.pedidos.filter((p) => p.data === data).forEach((p) => regs.push({ tipo: 'pedido', id: p.id, data, cliente: p.cliente, obs: p.obs, itens: p.itens, criadoEm: p.criadoEm || '' }));
      return regs;
    }
    /** Últimos registros de venda no período (mais recentes primeiro). */
    function ultimasVendas(ini, fim, n) {
      const datas = [...new Set(b.vendas.map((v) => v.data).concat(b.pedidos.map((p) => p.data)))].filter((d) => d >= ini && d <= fim).sort().reverse();
      const out = [];
      for (const d of datas) { out.push(...registrosDoDia(d).reverse()); if (out.length >= n) break; }
      return out.slice(0, n);
    }

    const noPeriodo = (ini, fim, dias) => { const s = dias ? new Set(dias) : null; return (d) => d >= ini && d <= fim && (!s || s.has(d)); };
    /** Itens (achatados, com a data) no período, opcionalmente só de alguns produtos e só de alguns dias. */
    function itensPeriodo(ini, fim, ids, dias) {
      const filtro = ids ? new Set(ids) : null;
      const ok = noPeriodo(ini, fim, dias);
      const pega = (i) => !filtro || filtro.has(i.produtoId);
      return b.vendas.filter((v) => ok(v.data)).flatMap((v) => v.itens.filter(pega).map((i) => Object.assign({ data: v.data }, i)))
        .concat(b.pedidos.filter((p) => ok(p.data)).flatMap((p) => p.itens.filter(pega).map((i) => Object.assign({ data: p.data, pedidoId: p.id }, i))));
    }
    const resumo = (ini, fim, ids, dias) => agregar(itensPeriodo(ini, fim, ids, dias), ordemProduto);
    /** Dias que têm qualquer movimentação (venda, consumo próprio ou perda) entre ini e fim. */
    function diasComMovimento(ini, fim) {
      const s = new Set();
      [b.vendas, b.pedidos, b.consumos, b.perdas, b.abatValor].forEach((l) => l.forEach((x) => { if (x.data >= ini && x.data <= fim) s.add(x.data); }));
      return s;
    }

    /* ----- consumo próprio e perdas (não são venda: nunca entram no faturamento) ----- */
    const listaBaixa = (tipo) => (tipo === 'perda' ? b.perdas : b.consumos);
    const baixa = (tipo, id) => listaBaixa(tipo).find((x) => x.id === id) || null;
    function salvarBaixa(tipo, d, id) {
      const perda = tipo === 'perda';
      const lista = listaBaixa(tipo);
      if (!D.valida(d.data)) erro('Informe uma data válida.');
      const qtd = num(d.qtd);
      if (isNaN(qtd) || qtd < 1 || !Number.isInteger(qtd)) erro('Informe a quantidade: número inteiro de 1 para cima.');
      if (perda && !MOTIVOS_PERDA[d.motivo]) erro('Escolha o motivo da perda.');
      const obs = String(d.obs || '').trim().slice(0, 200);
      let x = id ? lista.find((y) => y.id === id) : null;
      if (id && !x) erro('Registro não encontrado.');
      const p = produto(d.produtoId);
      if (!p) erro('Escolha o produto.');
      if (!x || x.produtoId !== p.id) {
        if (!p.ativo) erro(`"${p.nome}" está desativado.`);
      }
      const v = { data: d.data, qtd, obs };
      if (perda) v.motivo = d.motivo;
      if (x) {
        if (x.produtoId !== p.id) Object.assign(x, { produtoId: p.id, nome: p.nome, custo: p.custo, preco: p.preco }); // trocou o produto: copia custo e preço atuais
        Object.assign(x, v, { atualizadoEm: agoraISO() });
      } else {
        x = Object.assign({ id: uid(), produtoId: p.id, nome: p.nome, custo: p.custo, preco: p.preco }, v, { criadoEm: agoraISO() });
        lista.push(x);
      }
      salvar(); return x;
    }
    function excluirBaixa(tipo, id) {
      if (tipo === 'perda') b.perdas = b.perdas.filter((x) => x.id !== id); else b.consumos = b.consumos.filter((x) => x.id !== id);
      salvar();
    }
    const baixasPeriodo = (tipo, ini, fim, dias) => { const ok = noPeriodo(ini, fim, dias); return listaBaixa(tipo).filter((x) => ok(x.data)).sort((a, c) => a.data.localeCompare(c.data) || String(a.criadoEm).localeCompare(String(c.criadoEm))); };
    /** Totais de uma lista de consumo/perdas: quantidade e custo (qtd × custo copiado no registro). */
    function resumoBaixas(lista) {
      const r = { qtd: 0, custo: 0, porProduto: [], porMotivo: [] };
      const pp = new Map(), pm = new Map();
      for (const x of lista) {
        const c = r2(x.qtd * x.custo);
        r.qtd += x.qtd; r.custo = r2(r.custo + c);
        const g = pp.get(x.produtoId) || { produtoId: x.produtoId, nome: x.nome, qtd: 0, custo: 0 };
        g.qtd += x.qtd; g.custo = r2(g.custo + c); pp.set(x.produtoId, g);
        if (x.motivo) { const m = pm.get(x.motivo) || { motivo: x.motivo, nome: MOTIVOS_PERDA[x.motivo] || x.motivo, qtd: 0, custo: 0 }; m.qtd += x.qtd; m.custo = r2(m.custo + c); pm.set(x.motivo, m); }
      }
      r.porProduto = [...pp.values()].sort((a, c) => ordemProduto(a.produtoId) - ordemProduto(c.produtoId));
      r.porMotivo = [...pm.values()].sort((a, c) => c.qtd - a.qtd);
      return r;
    }

    /* ----- abatimentos do fechamento (o que é descontado do TOTAL a receber) ----- */
    /** Preço de venda de um abatimento por quantidade: o copiado no registro; registros antigos usam o preço do cadastro. */
    const precoAbatimento = (x) => { if (typeof x.preco === 'number' && x.preco > 0) return x.preco; const p = produto(x.produtoId); return p ? p.preco : 0; };
    /** Abatimentos por quantidade no período: consumo próprio + perdas (mesmos registros, nunca duplicados). */
    function abatProdutosPeriodo(ini, fim, dias) {
      const ok = noPeriodo(ini, fim, dias);
      const comPreco = (x) => { const pu = precoAbatimento(x); return Object.assign(x, { precoUnit: pu, valor: r2(x.qtd * pu) }); };
      return b.consumos.filter((x) => ok(x.data)).map((x) => comPreco(Object.assign({ tipo: 'consumo', motivoNome: 'Consumo próprio' }, x, { motivo: 'consumo' })))
        .concat(b.perdas.filter((x) => ok(x.data)).map((x) => comPreco(Object.assign({ tipo: 'perda', motivoNome: MOTIVOS_PERDA[x.motivo] || x.motivo }, x))))
        .sort((a, c) => a.data.localeCompare(c.data) || String(a.criadoEm).localeCompare(String(c.criadoEm)));
    }
    const abatValor = (id) => b.abatValor.find((x) => x.id === id) || null;
    function salvarAbatValor(d, id) {
      if (!D.valida(d.data)) erro('Informe uma data válida.');
      const valor = num(d.valor);
      if (isNaN(valor) || valor <= 0) erro('Informe o valor do abatimento, maior que zero.');
      if (!MOTIVOS_VALOR[d.motivo]) erro('Escolha o motivo do abatimento.');
      const v = { data: d.data, valor: r2(valor), motivo: d.motivo, obs: String(d.obs || '').trim().slice(0, 200) };
      let x = id ? abatValor(id) : null;
      if (id && !x) erro('Abatimento não encontrado.');
      if (x) Object.assign(x, v, { atualizadoEm: agoraISO() });
      else { x = Object.assign({ id: uid() }, v, { criadoEm: agoraISO() }); b.abatValor.push(x); }
      salvar(); return x;
    }
    function excluirAbatValor(id) { b.abatValor = b.abatValor.filter((x) => x.id !== id); salvar(); }
    const abatValorPeriodo = (ini, fim, dias) => { const ok = noPeriodo(ini, fim, dias); return b.abatValor.filter((x) => ok(x.data)).sort((a, c) => a.data.localeCompare(c.data) || String(a.criadoEm).localeCompare(String(c.criadoEm))); };
    /**
     * TOTAL A RECEBER do período (não é lucro: não usa custos).
     *   valor dos produtos = faturamento bruto − (qtd abatida × preço de cada produto)
     *   TOTAL = valor dos produtos − descontos já registrados nas vendas − taxas − abatimentos em dinheiro
     * Cada registro entra uma única vez; descontos das vendas não são repetidos nos ajustes.
     */
    function resumoReceber(per) {
      const itens = itensPeriodo(per.ini, per.fim, null, per.dias);
      const ag = agregar(itens, ordemProduto);
      const t = ag.total;
      const prods = abatProdutosPeriodo(per.ini, per.fim, per.dias);
      const valores = abatValorPeriodo(per.ini, per.fim, per.dias);
      const qtdAbatida = prods.reduce((s, x) => s + x.qtd, 0);
      const valorAbatido = r2(prods.reduce((s, x) => s + x.valor, 0));
      const valorDinheiro = r2(valores.reduce((s, x) => s + x.valor, 0));
      const porMotivo = [], pm = new Map();
      prods.forEach((x) => { let g = pm.get(x.motivoNome); if (!g) { g = { nome: x.motivoNome, qtd: 0, valor: 0 }; pm.set(x.motivoNome, g); porMotivo.push(g); } g.qtd += x.qtd; g.valor = r2(g.valor + x.valor); });
      const porMotivoValor = [], pv = new Map();
      valores.forEach((x) => { const n = MOTIVOS_VALOR[x.motivo] || x.motivo; let g = pv.get(n); if (!g) { g = { nome: n, valor: 0 }; pv.set(n, g); porMotivoValor.push(g); } g.valor = r2(g.valor + x.valor); });
      const vendidoPorProd = new Map(ag.porProduto.map((p) => [p.produtoId, p.qtd]));
      const abatPorProd = new Map(); prods.forEach((x) => abatPorProd.set(x.produtoId, (abatPorProd.get(x.produtoId) || 0) + x.qtd));
      const excesso = [...abatPorProd].filter(([id, q]) => q > (vendidoPorProd.get(id) || 0)).map(([id, q]) => { const x = prods.find((y) => y.produtoId === id); return `${x.nome}: ${q} abatido(s), ${vendidoPorProd.get(id) || 0} vendido(s)`; });
      const valorProdutos = r2(t.bruto - valorAbatido);
      return {
        ag, t, prods, valores, porMotivo, porMotivoValor, excesso,
        qtdVendida: t.qtd, qtdAbatida, qtdConsiderada: t.qtd - qtdAbatida,
        valorAbatido, valorProdutos, descontosVendas: t.desc, taxas: t.taxa, valorDinheiro,
        total: r2(valorProdutos - t.desc - t.taxa - valorDinheiro),
      };
    }

    /** Agrupa por dia, semana ou mês: [{chave, ini, fim, rotulo, porProduto, total}]. */
    function resumoAgrupado(ini, fim, ids, modo) {
      const grupos = new Map();
      for (const it of itensPeriodo(ini, fim, ids)) {
        let chave, gi, gf, rotulo;
        if (modo === 'semana') { const s = D.semana(it.data); chave = s.ini; gi = s.ini; gf = s.fim; rotulo = `Semana de ${D.br(s.ini)} a ${D.br(s.fim)}`; }
        else if (modo === 'mes') { const ym = it.data.slice(0, 7); const m = D.mes(ym); chave = ym; gi = m.ini; gf = m.fim; rotulo = D.nomeMes(ym); }
        else { chave = it.data; gi = gf = it.data; rotulo = `${D.br(it.data)} — ${D.diaSemana(it.data)}`; }
        if (!grupos.has(chave)) grupos.set(chave, { chave, ini: gi, fim: gf, rotulo, itens: [] });
        grupos.get(chave).itens.push(it);
      }
      return [...grupos.values()].sort((a, c) => a.chave.localeCompare(c.chave)).map((g) => Object.assign(g, agregar(g.itens, ordemProduto)));
    }

    /** Evolução das últimas n semanas ou meses terminando em 'fim' (todos os produtos). */
    function evolucao(tipo, fim, n) {
      const pontos = [];
      if (tipo === 'diario') { // dia a dia, do dia 1 do mês de 'fim' até 'fim'
        for (let d = fim.slice(0, 8) + '01'; d <= fim; d = D.add(d, 1)) pontos.push(Object.assign({ ini: d, fim: d, rotulo: String(Number(d.slice(8))) }, resumo(d, d, null).total));
        return pontos;
      }
      for (let k = n - 1; k >= 0; k--) {
        let ini, f, rotulo;
        if (tipo === 'mensal') { const ym = D.addMes(fim.slice(0, 7), -k); const m = D.mes(ym); ini = m.ini; f = m.fim; rotulo = MESES[Number(ym.slice(5)) - 1].slice(0, 3) + '/' + ym.slice(2, 4); }
        else { ini = D.add(D.inicioSemana(fim), -7 * k); f = D.add(ini, 6); rotulo = D.curta(ini); }
        pontos.push(Object.assign({ ini, fim: f, rotulo }, resumo(ini, f, null).total));
      }
      return pontos;
    }

    /* ----- diárias (separadas das vendas: nunca entram nos cálculos das sobremesas) ----- */
    function validarDiaria(d) {
      if (!D.valida(d.data)) erro('Informe uma data válida.');
      const descricao = String(d.descricao || '').trim();
      if (!descricao) erro('Informe uma descrição para a diária.');
      const valor = num(d.valor);
      if (isNaN(valor) || valor <= 0) erro('Informe um valor maior que zero.');
      return { data: d.data, descricao, valor: r2(valor), obs: String(d.obs || '').trim() };
    }
    function salvarDiaria(d, id) {
      const v = validarDiaria(d);
      let x = id ? b.diarias.find((y) => y.id === id) : null;
      if (id && !x) erro('Diária não encontrada.');
      if (x) Object.assign(x, v, { atualizadoEm: agoraISO() });
      else { x = Object.assign({ id: uid(), criadoEm: agoraISO() }, v); b.diarias.push(x); }
      salvar(); return x;
    }
    function excluirDiaria(id) { b.diarias = b.diarias.filter((x) => x.id !== id); salvar(); }
    const diariasPeriodo = (ini, fim) => b.diarias.filter((x) => x.data >= ini && x.data <= fim).sort((a, c) => a.data.localeCompare(c.data));
    const diaria = (id) => b.diarias.find((x) => x.id === id) || null;

    /* ----- finanças pessoais (privado: nunca vai para o PDF) ----- */
    const TIPOS_PESSOAL = { entrada: 'Entrada', saida: 'Saída', investimento: 'Investimento' };
    function salvarLancamento(d, id) {
      if (!D.valida(d.data)) erro('Informe uma data válida.');
      if (!TIPOS_PESSOAL[d.tipo]) erro('Escolha o tipo do lançamento.');
      const descricao = String(d.descricao || '').trim();
      if (!descricao) erro('Informe uma descrição.');
      const valor = num(d.valor);
      if (isNaN(valor) || valor <= 0) erro('Informe um valor maior que zero.');
      const v = { data: d.data, tipo: d.tipo, descricao, valor: r2(valor) };
      let x = id ? b.pessoal.find((y) => y.id === id) : null;
      if (id && !x) erro('Lançamento não encontrado.');
      if (x) Object.assign(x, v); else { x = Object.assign({ id: uid(), criadoEm: agoraISO() }, v); b.pessoal.push(x); }
      salvar(); return x;
    }
    function excluirLancamento(id) { b.pessoal = b.pessoal.filter((x) => x.id !== id); salvar(); }
    const lancamento = (id) => b.pessoal.find((x) => x.id === id) || null;
    function resumoPessoal() {
      const s = { entradas: 0, saidas: 0, investido: 0 };
      b.pessoal.forEach((x) => { if (x.tipo === 'entrada') s.entradas = r2(s.entradas + x.valor); else if (x.tipo === 'saida') s.saidas = r2(s.saidas + x.valor); else s.investido = r2(s.investido + x.valor); });
      s.saldo = r2(s.entradas - s.saidas - s.investido);
      return s;
    }

    /* ----- backup ----- */
    const exportar = () => JSON.stringify(b, null, 2);
    function importar(texto) {
      let dados;
      try { dados = JSON.parse(texto); } catch (e) { erro('O arquivo não é um backup válido (JSON inválido).'); }
      if (!dados || !Array.isArray(dados.produtos) || !Array.isArray(dados.vendas)) erro('O arquivo não parece ser um backup deste sistema.');
      b = migrar(dados); salvar();
    }

    /* ----- fechamento / PDF ----- */
    function primeiraData() {
      const a = b.vendas[0] ? b.vendas[0].data : null, c = b.pedidos[0] ? b.pedidos[0].data : null;
      return a && c ? (a < c ? a : c) : a || c;
    }
    function cabecalhoFechamento(per, itens) {
      const nDias = new Set(itens.map((i) => i.data)).size;
      const ini = per.ini === '0000-01-01' ? (primeiraData() || D.hoje()) : per.ini;
      const fim = per.fim === '9999-12-31' ? D.hoje() : per.fim;
      const agora = new Date();
      const gerado = agora.toLocaleDateString('pt-BR') + ' às ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      let h = `<div class="rel-cab">${LOGO_SVG}<div><div class="rel-marca">${esc(NOME_SISTEMA)}</div><h1>Fechamento de Vendas</h1></div></div>`;
      if (per.dias) {
        h += `<div class="meta">Tipo de fechamento: <b>${esc(per.tipo || 'Final de semana')}</b> · ${nDias} dia(s) com vendas</div>
<div class="dias-fech sec-dias"><span>Dias do fechamento</span>${per.dias.length ? `<ul>${per.dias.map((d) => `<li><b>${D.diaSemanaCap(d)}</b> — ${D.br(d)}</li>`).join('')}</ul>` : '<p>Nenhum dia selecionado.</p>'}</div>`;
      } else {
        h += `<div class="meta">Tipo de fechamento: <b>${esc(per.tipo || 'Período')}</b> · Período: <b>${esc(per.rotulo)}</b> (${D.br(ini)} a ${D.br(fim)}) · ${nDias} dia(s) com vendas</div>`;
        const diasVenda = [...new Set(itens.map((i) => i.data))].sort();
        if (diasVenda.length && diasVenda.length <= 31) h += `<div class="dias-fech sec-dias"><span>Dias com vendas</span><ul>${diasVenda.map((d) => `<li><b>${D.diaSemanaCap(d)}</b> — ${D.br(d)}</li>`).join('')}</ul></div>`;
      }
      return h + `<div class="meta gerado">Relatório gerado em ${gerado}. Esta é a data de emissão do documento, não uma data de venda.</div>`;
    }
    function secaoDiarias(per) {
      const ds = diariasPeriodo(per.ini, per.fim);
      const tot = r2(ds.reduce((s, x) => s + x.valor, 0));
      let h = `<h2 class="sec-diarias">Diárias (seção separada)</h2>`;
      h += ds.length
        ? `<table><thead><tr><th>Data</th><th>Descrição</th><th class="n">Valor</th></tr></thead><tbody>${ds.map((x) => `<tr><td>${D.br(x.data)}</td><td>${esc(x.descricao)}${x.obs ? ' — ' + esc(x.obs) : ''}</td><td class="n">${moeda(x.valor)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Total de diárias</td><td class="n">${moeda(tot)}</td></tr></tfoot></table>`
        : `<p>Nenhuma diária registrada neste período.</p>`;
      return h + `<p class="obs">As diárias não fazem parte dos totais das sobremesas.</p>`;
    }

    /**
     * HTML do PDF de fechamento.
     * modelo 'simples' : SOMENTE faturamento bruto (com desconto e taxa informativos), como antes.
     * modelo 'completo': vendas, descontos, líquido, consumo próprio, perdas, custos e lucro.
     * Nunca mostra investimentos, saldo pessoal nem finanças pessoais.
     * per.dias (opcional) = lista exata de dias do fechamento (ex.: sábado e domingo).
     */
    function htmlFechamento(per, incluirDiarias, observacao, modelo) {
      const itens = itensPeriodo(per.ini, per.fim, null, per.dias);
      const ag = agregar(itens, ordemProduto);
      const t = ag.total;
      const obs = String(observacao || '').trim();
      const blocoObs = obs ? `<h2>Observação</h2><div class="observacao sec-observacao">${esc(obs)}</div>` : '';
      let h = `<div class="rel">` + cabecalhoFechamento(per, itens);

      if (modelo !== 'completo') {
        h += `<h2>Resultado por produto</h2>`;
        if (!ag.porProduto.length) h += `<p>Nenhuma venda registrada neste período.</p>`;
        else h += `<div class="blocos sec-produtos">${ag.porProduto.map((p) => `<table class="bloco-produto"><thead><tr><th colspan="2">${esc(p.nome)}</th></tr></thead><tbody>
<tr><td>Quantidade</td><td class="n">${p.qtd}</td></tr>
<tr><td>Preço unitário</td><td class="n">${faixaPrecos(p.precos)}</td></tr>
<tr><td>Faturamento bruto</td><td class="n"><b>${moeda(p.bruto)}</b></td></tr>
<tr><td>Desconto</td><td class="n">${moeda(p.desc)}</td></tr>
<tr><td>Taxa</td><td class="n">${moeda(p.taxa)}</td></tr>
</tbody></table>`).join('')}</div>`;
        h += `<h2>Resultado consolidado das sobremesas</h2>
<div class="resumo sec-consolidado">
<div><span>Quantidade total vendida</span><b>${t.qtd}</b></div>
<div><span>Desconto total</span><b>${moeda(t.desc)}</b></div>
</div>`;
        h += blocoObs;
        h += `<div class="cartao-total sec-total"><span>TOTAL</span><b>${moeda(t.bruto)}</b><small>Faturamento bruto de todas as sobremesas do período</small></div>`;
      } else {
        // PDF de fechamento: TOTAL A RECEBER (sem lucro, sem custos)
        const r = resumoReceber(per);
        const temTaxa = t.taxa > 0;
        const descOferta = r2(itens.reduce((s, i) => s + (i.descOferta || 0), 0));
        // 1) vendas
        h += `<h2>Resumo das vendas</h2>`;
        if (!ag.porProduto.length) h += `<p>Nenhuma venda registrada neste período.</p>`;
        else {
          const cols = (p) => `<td class="n">${p.qtd}</td><td class="n">${moeda(p.bruto)}</td><td class="n">${moeda(p.desc)}</td>${temTaxa ? `<td class="n">${moeda(p.taxa)}</td>` : ''}`;
          h += `<table class="sec-vendas"><thead><tr><th>Produto</th><th class="n">Preço unit.</th><th class="n">Qtd</th><th class="n">Fat. bruto</th><th class="n">Descontos</th>${temTaxa ? '<th class="n">Taxas</th>' : ''}</tr></thead><tbody>
${ag.porProduto.map((p) => `<tr><td>${esc(p.nome)}</td><td class="n">${faixaPrecos(p.precos)}</td>${cols(p)}</tr>`).join('')}</tbody>
<tfoot><tr><td>Total</td><td class="n">—</td>${cols(t)}</tr></tfoot></table>`;
          if (t.desc > 0) h += `<p class="obs">Descontos registrados nas próprias vendas: ${moeda(descOferta)} em ofertas por quantidade e ${moeda(r2(t.desc - descOferta))} em descontos manuais. Eles são descontados uma única vez no resumo final.</p>`;
        }
        // 2) abatimentos
        h += `<h2>Movimentações adicionais</h2><div class="grade-mov">`;
        h += `<div class="sec-abat-produtos"><h3>Abatimentos de produtos</h3>${r.prods.length
          ? `<ul class="lista-abat">${r.porMotivo.map((g) => `<li>${esc(g.nome)}: <b>${g.qtd} un.</b> (${moeda(g.valor)})</li>`).join('')}</ul>
<table><thead><tr><th>Data</th><th>Produto</th><th>Motivo</th><th class="n">Qtd</th><th class="n">Valor</th></tr></thead><tbody>${r.prods.map((x) => `<tr><td>${D.curta(x.data)}</td><td>${esc(x.nome)}</td><td>${esc(x.motivoNome)}${x.obs ? ` <small>(${esc(x.obs)})</small>` : ''}</td><td class="n">${x.qtd}</td><td class="n">${moeda(x.valor)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">Total</td><td class="n">${r.qtdAbatida}</td><td class="n">${moeda(r.valorAbatido)}</td></tr></tfoot></table>`
          : '<p>Nenhum abatimento de produtos.</p>'}</div>`;
        h += `<div class="sec-abat-valor"><h3>Abatimentos em dinheiro</h3>${r.valores.length
          ? `<ul class="lista-abat">${r.porMotivoValor.map((g) => `<li>${esc(g.nome)}: <b>${moeda(g.valor)}</b></li>`).join('')}</ul>
<table><thead><tr><th>Data</th><th>Motivo</th><th class="n">Valor</th></tr></thead><tbody>${r.valores.map((x) => `<tr><td>${D.curta(x.data)}</td><td>${esc(MOTIVOS_VALOR[x.motivo] || x.motivo)}${x.obs ? ` <small>(${esc(x.obs)})</small>` : ''}</td><td class="n">${moeda(x.valor)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Total</td><td class="n">${moeda(r.valorDinheiro)}</td></tr></tfoot></table>`
          : '<p>Nenhum abatimento em dinheiro.</p>'}</div></div>`;
        // 3) resumo final
        const lin = (rot, v, cl) => `<tr${cl ? ` class="${cl}"` : ''}><td>${rot}</td><td class="n">${v}</td></tr>`;
        h += `<h2>Resumo final</h2>
<table class="dre sec-resultado"><tbody>
${lin('Quantidade total vendida', r.qtdVendida)}
${lin('(−) Quantidade abatida', r.qtdAbatida)}
${lin('(=) Quantidade considerada para pagamento', r.qtdConsiderada, 'forte')}
${lin('Valor dos produtos', moeda(r.valorProdutos))}
${t.desc > 0 ? lin('(−) Descontos já registrados nas vendas', moeda(t.desc)) : ''}
${temTaxa ? lin('(−) Taxas', moeda(t.taxa)) : ''}
${lin('(−) Abatimentos em dinheiro', moeda(r.valorDinheiro))}
${lin('(=) Total a receber', moeda(r.total), 'forte')}
</tbody></table>
<p class="obs">Valor dos produtos = faturamento bruto (${moeda(t.bruto)}) menos os produtos abatidos (${moeda(r.valorAbatido)}), cada um pelo seu preço. Consumo próprio e perdas não são vendas e nunca entram no faturamento.</p>`;
        h += blocoObs;
        h += `<div class="cartao-total sec-total"><span>TOTAL</span><b>${moeda(r.total)}</b></div>`;
      }
      if (incluirDiarias) h += secaoDiarias(per);
      return h + `</div>`;
    }

    return {
      config, definirConfig,
      produtos, ativos, produto, corProduto, ordemProduto, temVendas, qtdVendida,
      criarProduto, editarProduto, definirAtivo, excluirProduto,
      salvarOferta, definirOfertaAtiva, excluirOferta, ofertasAtivas, ofertaPara,
      vendaDoDia, linhasRegistro, salvarDia, excluirDia, itensPeriodo, resumo, resumoAgrupado, evolucao,
      pedido, linhasPedido, salvarPedido, excluirPedido, registrosDoDia, ultimasVendas, diasComMovimento,
      baixa, salvarBaixa, excluirBaixa, baixasPeriodo, resumoBaixas,
      salvarAbatValor, excluirAbatValor, abatValor, abatValorPeriodo, abatProdutosPeriodo, precoAbatimento, resumoReceber,
      salvarDiaria, excluirDiaria, diariasPeriodo, diaria,
      salvarLancamento, excluirLancamento, lancamento, resumoPessoal, TIPOS_PESSOAL,
      exportar, importar, htmlFechamento,
      vendas: () => b.vendas, pedidos: () => b.pedidos, diarias: () => b.diarias, pessoal: () => b.pessoal,
      primeiraData,
      _base: () => b,
    };
  }

  return { criarLoja, calcItem, calcLinha, melhorOferta, ofertaDaLinha, agregar, destaques, faixaPrecos, migrar, r2, num, moeda, pct, esc, D, MESES, ErroValidacao, CHAVE, N_CORES, LOGO_SVG, NOME_SISTEMA, MOTIVOS_PERDA, MOTIVOS_VALOR, interpretarAbatimento };
})();

// ===== INTERFACE =====
(function () {
  'use strict';
  if (typeof document === 'undefined') return; // permite carregar o núcleo fora do navegador (testes)
  const { D, moeda, pct, esc, r2 } = CF;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const conteudo = $('#conteudo');

  let armazenamento;
  try { localStorage.setItem('__teste__', '1'); localStorage.removeItem('__teste__'); armazenamento = localStorage; }
  catch (e) { const m = new Map(); armazenamento = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; setTimeout(() => aviso('Atenção: este navegador bloqueou o armazenamento. Os dados não serão salvos ao fechar.', true), 300); }
  const loja = CF.criarLoja(armazenamento);
  window.__loja = loja; // acesso para testes/console
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  let hoje = D.hoje();
  /** Sábado do fim de semana de referência: o atual (sáb/dom) ou o último que passou. */
  const sabadoRef = (d) => { const w = D.dow(d); return w === 5 ? d : w === 6 ? D.add(d, -1) : D.add(d, -(w + 2)); };
  const periodoPadrao = (modo) => ({ modo, dia: hoje, mes: hoje.slice(0, 7), ini: hoje.slice(0, 8) + '01', fim: hoje, fds: sabadoRef(hoje), dias: null });
  const estado = {
    aba: 'dashboard',
    dashMes: hoje.slice(0, 7), // o Dashboard sempre abre no mês atual
    periodos: { historico: periodoPadrao('mes'), relatorio: periodoPadrao('mes'), fechamento: periodoPadrao('fds'), diarias: periodoPadrao('mes'), consumo: periodoPadrao('mes'), perdas: periodoPadrao('mes') },
    filtroProdutos: null, // null = todos
    agrup: 'dia',
    evol: 'diario',
    vendaForm: { data: hoje, cliente: '', obs: '' },
    editandoPedido: null,
    editandoDiaLegado: null, // data de um registro antigo "total do dia" em edição
    vendaSuja: false,
    editandoProduto: null,
    ofertasProduto: null,
    editandoOferta: null,
    editandoBaixa: { consumo: null, perda: null },
    abat: { edit: null, sugestao: null, texto: '', rascunho: null }, // ajustes do fechamento
    editandoDiaria: null,
    editandoLanc: null,
    incluirDiarias: false,
    modeloPDF: 'completo',
    observacao: '',
  };
  const marcaLogo = $('#marca-logo');
  if (marcaLogo) marcaLogo.innerHTML = CF.LOGO_SVG;
  { const fav = document.createElement('link'); fav.rel = 'icon'; fav.href = 'data:image/svg+xml,' + encodeURIComponent(CF.LOGO_SVG); document.head.appendChild(fav); }

  /* ---------- tema (escuro por padrão; escolha salva) ---------- */
  function aplicarTema(tema) {
    document.documentElement.dataset.tema = tema === 'claro' ? 'claro' : 'escuro';
    const b = $('#btn-tema');
    b.setAttribute('aria-label', tema === 'claro' ? 'Tema claro ativo. Tocar para usar o tema escuro' : 'Tema escuro ativo. Tocar para usar o tema claro');
    b.title = tema === 'claro' ? 'Tema claro (tocar para escuro)' : 'Tema escuro (tocar para claro)';
  }
  aplicarTema(loja.config('tema'));
  $('#btn-tema').addEventListener('click', () => {
    const novo = loja.config('tema') === 'claro' ? 'escuro' : 'claro';
    tentar(() => loja.definirConfig('tema', novo));
    aplicarTema(novo);
  });

  /* ---------- menu lateral ---------- */
  const telaGrande = window.matchMedia('(min-width: 900px)');
  function menuVisivel() { return telaGrande.matches ? !document.body.classList.contains('menu-recolhido') : document.body.classList.contains('menu-aberto'); }
  function atualizarBotaoMenu() { $('#btn-menu').setAttribute('aria-expanded', String(menuVisivel())); }
  function alternarMenu() {
    if (telaGrande.matches) {
      const recolher = !document.body.classList.contains('menu-recolhido');
      document.body.classList.toggle('menu-recolhido', recolher);
      tentar(() => loja.definirConfig('menuRecolhido', recolher));
    } else {
      document.body.classList.toggle('menu-aberto');
    }
    atualizarBotaoMenu();
  }
  function fecharMenuCelular() { if (!telaGrande.matches) { document.body.classList.remove('menu-aberto'); atualizarBotaoMenu(); } }
  document.body.classList.toggle('menu-recolhido', !!loja.config('menuRecolhido'));
  $('#btn-menu').addEventListener('click', alternarMenu);
  $('#fundo-menu').addEventListener('click', fecharMenuCelular);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharMenuCelular(); });
  telaGrande.addEventListener('change', () => { document.body.classList.remove('menu-aberto'); atualizarBotaoMenu(); });
  $('#menu').addEventListener('click', (e) => { const b = e.target.closest('button[data-aba]'); if (b) { irPara(b.dataset.aba); fecharMenuCelular(); } });
  atualizarBotaoMenu();

  /* ---------- utilidades de interface ---------- */
  let tAviso;
  function aviso(m, ehErro) {
    const a = $('#aviso'); a.textContent = m; a.className = ehErro ? 'erro' : ''; a.style.display = 'block';
    clearTimeout(tAviso); tAviso = setTimeout(() => (a.style.display = 'none'), ehErro ? 6000 : 3000);
  }
  function tentar(fn, elMsg) {
    try { return fn(); }
    catch (e) {
      const m = e instanceof CF.ErroValidacao ? e.message : 'Erro inesperado: ' + e.message;
      if (elMsg) { elMsg.textContent = m; elMsg.className = 'msg erro'; } else aviso(m, true);
      if (!(e instanceof CF.ErroValidacao)) console.error(e);
      return undefined;
    }
  }
  const valorInput = (v) => (v ? String(v).replace('.', ',') : '');
  const ponto = (id) => `<span class="ponto" style="--c:${loja.corProduto(id)}"></span>`;
  const sinal = (v) => (v < 0 ? ' neg' : '');

  /* ---------- filtro de período ---------- */
  function resolverPeriodo(p) {
    if (p.modo === 'semana') { const s = D.semana(p.dia); return { ini: s.ini, fim: s.fim, tipo: 'Semanal', rotulo: `Semana de ${D.br(s.ini)} a ${D.br(s.fim)}` }; }
    if (p.modo === 'mes') { const m = D.mes(p.mes); return { ini: m.ini, fim: m.fim, tipo: 'Mensal', rotulo: D.nomeMes(p.mes) }; }
    if (p.modo === 'personalizado') {
      let ini = D.valida(p.ini) ? p.ini : hoje, fim = D.valida(p.fim) ? p.fim : hoje;
      if (ini > fim) [ini, fim] = [fim, ini];
      return { ini, fim, tipo: 'Período personalizado', rotulo: `${D.br(ini)} a ${D.br(fim)}` };
    }
    if (p.modo === 'fds') {
      // Final de semana: de quinta a segunda em volta do sábado; só entram os dias marcados que tiveram movimentação.
      const candidatos = [-2, -1, 0, 1, 2].map((k) => D.add(p.fds, k));
      const mov = loja.diasComMovimento(candidatos[0], candidatos[4]);
      const dias = (p.dias || candidatos).filter((d) => mov.has(d) && candidatos.includes(d)).sort();
      const ini = dias[0] || p.fds, fim = dias[dias.length - 1] || D.add(p.fds, 1);
      const rotulo = dias.length ? dias.map((d) => `${D.diaSemana(d).slice(0, 3)} ${D.br(d)}`).join(', ') : `Fim de semana de ${D.br(p.fds)} (sem dias com movimentação)`;
      return { ini, fim, dias, candidatos, mov, tipo: 'Final de semana', rotulo };
    }
    return { ini: '0000-01-01', fim: '9999-12-31', tipo: 'Todo o período', rotulo: 'Todo o período' };
  }
  function periodoHTML(chave) {
    const p = estado.periodos[chave];
    const anoAtual = Number(hoje.slice(0, 4));
    const anoMin = Math.min(anoAtual - 2, Number((loja.primeiraData() || hoje).slice(0, 4)));
    let campos = '', extra = '';
    if (p.modo === 'fds') {
      const r = resolverPeriodo(p);
      campos = `<label>Fim de semana (qualquer dia)<input type="date" data-campo="fds" value="${p.fds}"></label>`;
      extra = `<div class="dias-fds"><div class="rot-mini">Dias do fechamento: marque os dias em que você trabalhou (feriado prolongado: marque sexta e/ou segunda)</div><div class="chips">
        ${r.candidatos.map((d) => { const tem = r.mov.has(d); return `<label class="chip ${tem ? '' : 'inativo'}"><input type="checkbox" data-dia-fds="${d}" ${r.dias.includes(d) ? 'checked' : ''} ${tem ? '' : 'disabled'}>${D.diaSemanaCap(d)} ${D.curta(d)}${tem ? '' : ' · sem movimentação'}</label>`; }).join('')}
      </div></div>`;
    } else if (p.modo === 'semana') campos = `<label>Qualquer dia da semana<input type="date" data-campo="dia" value="${p.dia}"></label>`;
    else if (p.modo === 'mes') {
      const [a, m] = p.mes.split('-').map(Number);
      campos = `<label>Mês<select data-campo="mesM">${CF.MESES.map((n, i) => `<option value="${i + 1}"${i + 1 === m ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Ano<select data-campo="mesA">${Array.from({ length: anoAtual + 2 - anoMin }, (_, i) => anoMin + i).map((y) => `<option${y === a ? ' selected' : ''}>${y}</option>`).join('')}</select></label>`;
    } else if (p.modo === 'personalizado') campos = `<label>Data inicial<input type="date" data-campo="ini" value="${p.ini}"></label><label>Data final<input type="date" data-campo="fim" value="${p.fim}"></label>`;
    const navega = p.modo === 'semana' || p.modo === 'mes' || p.modo === 'fds';
    const modos = (chave === 'fechamento' ? [['fds', 'Final de semana']] : []).concat([['semana', 'Semana'], ['mes', 'Mês'], ['personalizado', 'Período personalizado'], ['tudo', 'Todo o período']]);
    return `<div class="periodo" data-chave="${chave}">
      <label>Período<select data-campo="modo">
        ${modos.map(([v, n]) => `<option value="${v}"${p.modo === v ? ' selected' : ''}>${n}</option>`).join('')}
      </select></label>${campos}
      ${navega ? `<div class="nav"><button class="btn" data-acao="per-ant" data-chave="${chave}" title="Anterior" aria-label="Período anterior">◀</button><button class="btn" data-acao="per-prox" data-chave="${chave}" title="Próximo" aria-label="Próximo período">▶</button></div>` : ''}
      ${p.modo === 'fds' ? '' : `<span class="rotulo">${esc(resolverPeriodo(p).rotulo)}</span>`}
      ${extra}
    </div>`;
  }
  function mudarPeriodo(chave, campo, valor) {
    const p = estado.periodos[chave];
    if (campo === 'modo') p.modo = valor;
    else if (campo === 'mesM') p.mes = p.mes.slice(0, 4) + '-' + String(valor).padStart(2, '0');
    else if (campo === 'mesA') p.mes = valor + p.mes.slice(4);
    else if (campo === 'fds') { if (D.valida(valor)) { p.fds = sabadoRef(D.dow(valor) <= 1 ? valor : D.add(D.inicioSemana(valor), 6)); p.dias = null; } }
    else if (D.valida(valor)) p[campo] = valor;
    render();
  }
  function navegarPeriodo(chave, dir) {
    const p = estado.periodos[chave];
    if (p.modo === 'semana') p.dia = D.add(p.dia, 7 * dir);
    else if (p.modo === 'mes') p.mes = D.addMes(p.mes, dir);
    else if (p.modo === 'fds') { p.fds = D.add(p.fds, 7 * dir); p.dias = null; }
    render();
  }
  function marcarDiaFds(chave, dia, marcado) {
    const p = estado.periodos[chave];
    const atual = new Set(resolverPeriodo(p).dias);
    if (marcado) atual.add(dia); else atual.delete(dia);
    p.dias = [...atual].sort();
    render();
  }

  /* ---------- tabela de resumo por produto ---------- */
  function tabelaResumo(ag, classe, rotuloTotal) {
    if (!ag.porProduto.length) return `<div class="vazio">Nenhuma venda encontrada para este filtro.</div>`;
    const lin = (p) => `<td class="n">${p.qtd}</td><td class="n">${moeda(p.bruto)}</td><td class="n">${moeda(p.desc)}</td><td class="n">${moeda(p.taxa)}</td><td class="n">${moeda(p.liq)}</td><td class="n">${moeda(p.custo)}</td><td class="n${sinal(p.lucro)}">${moeda(p.lucro)}</td>`;
    return `<div class="tabela-wrap"><table class="tab ${classe || ''}"><thead><tr><th>Produto</th><th class="n">Preço unit.</th><th class="n">Qtd</th><th class="n">Fat. bruto</th><th class="n">Descontos</th><th class="n">Taxas</th><th class="n">Fat. líquido</th><th class="n">Custo total</th><th class="n">Lucro líquido</th></tr></thead>
      <tbody>${ag.porProduto.map((p) => `<tr data-produto="${p.produtoId}"><td class="nome">${ponto(p.produtoId)}${esc(p.nome)}</td><td class="n">${CF.faixaPrecos(p.precos)}</td>${lin(p)}</tr>`).join('')}</tbody>
      <tfoot><tr><td>${rotuloTotal || 'Total consolidado'}</td><td class="n">—</td>${lin(ag.total)}</tr></tfoot></table></div>`;
  }

  /* ================= MÓDULO: DASHBOARD ================= */
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const itensTexto = (itens) => itens.map((i) => `${i.qtd}× ${esc(i.nome)}`).join(', ');
  const descRegistro = (r) => (r.tipo === 'dia' ? '<span class="tag">total do dia (registro antigo)</span> ' : r.cliente ? `<b>${esc(r.cliente)}</b> · ` : '') + itensTexto(r.itens);

  function abaDashboard() {
    const ym = estado.dashMes, m = D.mes(ym), atual = hoje.slice(0, 7);
    const ag = loja.resumo(m.ini, m.fim, null);
    const t = ag.total;
    const descOferta = r2(loja.itensPeriodo(m.ini, m.fim, null).reduce((s, i) => s + (i.descOferta || 0), 0));
    const cons = loja.resumoBaixas(loja.baixasPeriodo('consumo', m.ini, m.fim));
    const perd = loja.resumoBaixas(loja.baixasPeriodo('perda', m.ini, m.fim));
    const ds = CF.destaques(ag.porProduto, t);
    let h = '';
    if (!loja.produtos().length) h += `<div class="cartao"><h2>Comece por aqui</h2><p class="nota">Cadastre suas sobremesas (nome, preço e custo). Depois, registre cada venda.</p><div class="acoes"><button class="btn primario" data-aba-ir="produtos">Cadastrar sobremesas</button></div></div>`;
    h += `<div class="mes-nav" id="mes-nav">
      <button class="btn" data-acao="mes-ant" aria-label="Mês anterior" title="Mês anterior">◀</button>
      <div class="mes-titulo"><b>${capital(D.nomeMes(ym))}</b><small>${ym === atual ? 'Mês atual · muda sozinho quando o mês virar' : 'Mês anterior · os registros continuam guardados'}</small></div>
      <button class="btn" data-acao="mes-prox" aria-label="Próximo mês" title="Próximo mês" ${ym >= atual ? 'disabled' : ''}>▶</button>
      ${ym !== atual ? '<button class="btn" data-acao="mes-atual">Voltar ao mês atual</button>' : ''}
    </div>`;
    const k = (r, v, sub, cl) => `<div class="kpi ${cl || ''}"><div class="r">${r}</div><div class="v">${v}</div>${sub ? `<small>${sub}</small>` : ''}</div>`;
    h += `<div class="kpis principais" id="kpis">
      ${k('Faturamento líquido', moeda(t.liq), 'O que você recebeu', 'destaque')}
      ${k('Lucro', `<span class="${sinal(t.lucro)}">${moeda(t.lucro)}</span>`, 'Líquido − custo dos produtos vendidos', 'destaque')}
      ${k('Bolos vendidos', t.qtd + ' un.', ag.porProduto.length ? `${ag.porProduto.length} produto(s) diferente(s)` : 'Nenhuma venda ainda')}
    </div>
    <div class="kpis secundarios">
      ${k('Faturamento bruto', moeda(t.bruto))}
      ${k('Descontos concedidos', moeda(t.desc), t.desc ? `ofertas ${moeda(descOferta)} · manuais ${moeda(r2(t.desc - descOferta))}` : '')}
      ${t.taxa ? k('Taxas', moeda(t.taxa)) : ''}
      ${k('Custo dos vendidos', moeda(t.custo))}
      ${k('Consumo próprio', cons.qtd + ' un.', 'custo ' + moeda(cons.custo))}
      ${k('Produtos perdidos', perd.qtd + ' un.', 'custo ' + moeda(perd.custo))}
    </div>`;
    const dq = (r, p, v) => `<div class="kpi"><div class="r">${r}</div><div class="v">${p ? ponto(p.produtoId) + esc(p.nome) : '—'}</div><small>${p ? v(p) : 'Sem vendas no mês'}</small></div>`;
    h += `<div class="destaques">
      ${dq('Produto que mais vendeu', ds.maisVendido, (p) => p.qtd + ' unidades')}
      ${dq('Produto que mais faturou', ds.maisFaturou, (p) => moeda(p.bruto) + ' de faturamento bruto')}
      ${dq('Maior lucro', ds.maiorLucro, (p) => moeda(p.lucro) + ' de lucro')}
    </div>`;
    const part = [...ds.participacao].sort((a, c) => c.bruto - a.bruto);
    const rotEvol = { diario: 'Evolução do mês, dia a dia', semanal: 'Evolução semanal', mensal: 'Evolução mensal' }[estado.evol];
    const fimGraf = m.fim > hoje ? hoje : m.fim;
    h += `<div class="grade-2">
      <div class="cartao"><div class="cartao-cab"><h2>Produtos mais vendidos</h2><small>participação no faturamento bruto</small></div>
        ${part.length ? part.map((p) => `<div class="part-linha" data-dica="${esc(p.nome)}\n${pct(p.pct)} do faturamento bruto\n${moeda(p.bruto)}">
          <div class="part-nome">${ponto(p.produtoId)}<span>${esc(p.nome)}</span></div>
          <div class="part-trilho"><div class="part-barra" style="--c:${loja.corProduto(p.produtoId)};width:${Math.max(0, p.pct).toFixed(2)}%"></div></div>
          <div class="part-val"><b>${pct(p.pct)}</b> ${moeda(p.bruto)}</div></div>`).join('') : `<div class="vazio">Sem vendas no mês.</div>`}
      </div>
      <div class="cartao"><div class="cartao-cab"><h2>${rotEvol}</h2>
        <div class="alterna" role="group" aria-label="Agrupamento"><button data-acao="evol" data-v="diario" aria-pressed="${estado.evol === 'diario'}">Dias do mês</button><button data-acao="evol" data-v="semanal" aria-pressed="${estado.evol === 'semanal'}">Semanal</button><button data-acao="evol" data-v="mensal" aria-pressed="${estado.evol === 'mensal'}">Mensal</button></div></div>
        <div class="legenda"><span><i></i>Faturamento líquido</span><span><i class="tracejada"></i>Lucro</span></div>
        <div class="grafico" id="grafico"></div>
        <p class="nota">${estado.evol === 'diario' ? `De 01/${ym.slice(5)} até ${D.br(fimGraf)}` : `${estado.evol === 'mensal' ? 'Últimos 6 meses' : 'Últimas 8 semanas'} até ${D.br(fimGraf)}`}, todos os produtos.</p>
      </div>
    </div>`;
    const ult = loja.ultimasVendas(m.ini, m.fim, 8);
    const baixasProd = new Map();
    cons.porProduto.forEach((g) => baixasProd.set(g.produtoId, { nome: g.nome, produtoId: g.produtoId, c: g.qtd, p: 0, custo: g.custo }));
    perd.porProduto.forEach((g) => { const x = baixasProd.get(g.produtoId) || { nome: g.nome, produtoId: g.produtoId, c: 0, p: 0, custo: 0 }; x.p += g.qtd; x.custo = r2(x.custo + g.custo); baixasProd.set(g.produtoId, x); });
    h += `<div class="grade-2">
      <div class="cartao"><div class="cartao-cab"><h2>Últimas vendas do mês</h2><button class="btn peq" data-aba-ir="vendas">Ver histórico</button></div>
        ${ult.length ? `<div class="tabela-wrap"><table class="tab"><thead><tr><th>Data</th><th>Venda</th><th class="n">Qtd</th><th class="n">Líquido</th></tr></thead><tbody>
        ${ult.map((r) => { const a = CF.agregar(r.itens).total; return `<tr><td>${D.curta(r.data)}</td><td class="nome">${descRegistro(r)}</td><td class="n">${a.qtd}</td><td class="n">${moeda(a.liq)}</td></tr>`; }).join('')}
        </tbody></table></div>` : `<div class="vazio">Nenhuma venda no mês.</div>`}
      </div>
      <div class="cartao"><div class="cartao-cab"><h2>Consumo próprio e perdas</h2><small>não entram no faturamento</small></div>
        ${baixasProd.size ? `<div class="tabela-wrap"><table class="tab"><thead><tr><th>Produto</th><th class="n">Consumo</th><th class="n">Perdas</th><th class="n">Custo</th></tr></thead><tbody>
        ${[...baixasProd.values()].map((x) => `<tr><td class="nome">${ponto(x.produtoId)}${esc(x.nome)}</td><td class="n">${x.c}</td><td class="n">${x.p}</td><td class="n">${moeda(x.custo)}</td></tr>`).join('')}
        </tbody><tfoot><tr><td>Total</td><td class="n">${cons.qtd}</td><td class="n">${perd.qtd}</td><td class="n">${moeda(r2(cons.custo + perd.custo))}</td></tr></tfoot></table></div>
        ${perd.porMotivo.length ? `<p class="nota">Perdas por motivo: ${perd.porMotivo.map((x) => `${esc(x.nome)} (${x.qtd})`).join(' · ')}</p>` : ''}` : `<div class="vazio">Nenhum consumo próprio ou perda no mês.</div>`}
      </div>
    </div>`;
    h += `<div class="cartao"><div class="cartao-cab"><h2>Resultado por produto — ${esc(D.nomeMes(ym))}</h2></div>${tabelaResumo(ag)}
      <p class="nota">Diárias e finanças pessoais não entram nestes números. Consumo próprio e perdas aparecem à parte, sem entrar no faturamento.</p></div>`;
    return h;
  }
  function desenharGrafico() {
    const el = $('#grafico'); if (!el) return;
    const m = D.mes(estado.dashMes);
    const fim = m.fim > hoje ? hoje : m.fim; // não desenha dias/semanas/meses que ainda não chegaram
    const pts = loja.evolucao(estado.evol, fim, estado.evol === 'mensal' ? 6 : 8);
    if (!pts.length) { el.innerHTML = `<div class="vazio">Sem dados para mostrar.</div>`; return; }
    const W = 600, H = 250, mg = { t: 14, r: 86, b: 30, l: 74 };
    const iw = W - mg.l - mg.r, ih = H - mg.t - mg.b;
    const vals = pts.flatMap((p) => [p.liq, p.lucro]);
    let max = Math.max(0, ...vals), min = Math.min(0, ...vals);
    if (max === min) max = min + 100;
    const passoBruto = (max - min) / 4, mag = Math.pow(10, Math.floor(Math.log10(passoBruto)));
    const passo = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= passoBruto);
    min = Math.floor(min / passo) * passo; max = Math.ceil(max / passo) * passo;
    const x = (i) => mg.l + (pts.length === 1 ? iw / 2 : (i * iw) / (pts.length - 1));
    const y = (v) => mg.t + ((max - v) / (max - min)) * ih;
    const compacto = (v) => (Math.abs(v) >= 1000 ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : 'R$ ' + v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }));
    const muitos = pts.length > 12;
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução do faturamento líquido e do lucro">`;
    for (let v = min; v <= max + 1e-9; v += passo) s += `<line class="${Math.abs(v) < 1e-9 ? 'g-zero' : 'g-grade'}" x1="${mg.l}" x2="${W - mg.r}" y1="${y(v)}" y2="${y(v)}"/><text class="g-txt" x="${mg.l - 8}" y="${y(v) + 4}" text-anchor="end">${compacto(v)}</text>`;
    pts.forEach((p, i) => { if (!muitos || i === 0 || i === pts.length - 1 || (i + 1) % 5 === 0) s += `<text class="g-txt" x="${x(i)}" y="${H - 8}" text-anchor="middle">${p.rotulo}</text>`; });
    s += `<line class="g-mira" x1="0" x2="0" y1="${mg.t}" y2="${mg.t + ih}" visibility="hidden"/>`;
    const raio = muitos ? 3 : 4;
    const linha = (k, cl) => `<path class="${cl}" d="${pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[k]).toFixed(1)).join(' ')}"/>` + pts.map((p, i) => `<circle class="g-ponto-${cl.slice(2)}" cx="${x(i)}" cy="${y(p[k])}" r="${raio}"/>`).join('');
    s += linha('liq', 'g-liq') + linha('lucro', 'g-lucro');
    const ul = pts[pts.length - 1];
    let yl = y(ul.liq), yu = y(ul.lucro);
    if (Math.abs(yl - yu) < 14) { const mid = (yl + yu) / 2; if (ul.liq >= ul.lucro) { yl = mid - 7; yu = mid + 7; } else { yl = mid + 7; yu = mid - 7; } }
    s += `<text class="g-rot" x="${x(pts.length - 1) + 10}" y="${yl + 4}" font-weight="600">Líquido</text><text class="g-rot" x="${x(pts.length - 1) + 10}" y="${yu + 4}">Lucro</text>`;
    const banda = pts.length === 1 ? iw : iw / (pts.length - 1);
    pts.forEach((p, i) => {
      const titulo = estado.evol === 'diario' ? `${D.br(p.ini)} — ${D.diaSemana(p.ini)}` : estado.evol === 'mensal' ? p.rotulo : 'Semana de ' + D.br(p.ini) + ' a ' + D.br(p.fim);
      const dica = `${titulo}\nFat. bruto: ${moeda(p.bruto)}\nDescontos: ${moeda(p.desc)}\nFat. líquido: ${moeda(p.liq)}\nLucro: ${moeda(p.lucro)}\nQuantidade: ${p.qtd}`;
      s += `<rect class="g-alvo" x="${x(i) - banda / 2}" y="${mg.t}" width="${banda}" height="${ih}" data-dica="${esc(dica)}" data-mira="${x(i)}"/>`;
    });
    el.innerHTML = s + '</svg>';
  }

  /* ================= MÓDULO: REGISTRO DE VENDAS ================= */
  function abaVendas() {
    return (estado.editandoDiaLegado ? formDiaLegado(estado.editandoDiaLegado) : formPedido()) + historicoVendas();
  }
  /** Campos de uma linha de produto (usados na venda por cliente e no registro antigo por dia). */
  function linhaItemHTML(l, extraAttrs, extraInfo, rotDesc) {
    const mudou = l.gravado && l.cadastroAtual && (l.cadastroAtual.preco !== l.preco || l.cadastroAtual.custo !== l.custo || l.cadastroAtual.nome !== l.nome);
    return `<div class="item-venda" data-produto="${l.produtoId}" data-preco="${l.preco}" data-custo="${l.custo}" data-nome="${esc(l.nome)}" ${extraAttrs || ''}>
        <div class="prod">${ponto(l.produtoId)}<b>${esc(l.nome)}</b> ${!l.ativo ? '<span class="tag">desativado</span>' : ''}
          <small style="display:block">Preço ${moeda(l.preco)} · custo ${moeda(l.custo)}${mudou ? ' (valores da época desta venda)' : ''}</small>${extraInfo || ''}</div>
        <label>Quantidade<input class="in-qtd" type="number" min="0" step="1" inputmode="numeric" value="${l.qtd || ''}" placeholder="0"></label>
        <label>${rotDesc}<span class="grupo-desc"><select class="in-desc-tipo" aria-label="Tipo de desconto"><option value="nenhum"${l.descTipo === 'nenhum' ? ' selected' : ''}>Sem</option><option value="valor"${l.descTipo === 'valor' ? ' selected' : ''}>R$</option><option value="percentual"${l.descTipo === 'percentual' ? ' selected' : ''}>%</option></select><input class="in-desc-valor" type="text" inputmode="decimal" value="${valorInput(l.descInformado)}" placeholder="0,00" ${l.descTipo === 'nenhum' ? 'disabled' : ''}></span></label>
        <label>Taxa R$ (opcional)<input class="in-taxa" type="text" inputmode="decimal" value="${valorInput(l.taxa)}" placeholder="0,00"></label>
        <div class="res"><span>Preço normal<b class="c-bruto">—</b></span><span>Descontos<b class="c-desc">—</b></span><span>Valor recebido<b class="c-liq">—</b></span><span>Lucro<b class="c-lucro">—</b></span></div>
        <div class="oferta-linha"></div><div class="aviso-estoque"></div>
        <div class="erro-linha"></div></div>`;
  }
  function formPedido() {
    const ped = estado.editandoPedido ? loja.pedido(estado.editandoPedido) : null;
    const f = estado.vendaForm;
    const linhas = loja.linhasPedido(ped ? ped.id : null);
    let h = `<div class="cartao" id="form-venda" data-modo="pedido"><div class="cartao-cab"><h2>${ped ? 'Editar venda' : 'Nova venda'}</h2>
      ${ped ? `<span class="tag edit">Editando a venda de ${D.br(ped.data)}${ped.cliente ? ' · ' + esc(ped.cliente) : ''}</span>` : ''}</div>
      <p class="nota" style="margin:-4px 0 12px">Registre cada compra de um cliente. Se o produto tiver oferta para a quantidade comprada, o desconto é calculado sozinho.</p>
      <div class="form-linha" style="margin-bottom:12px"><label class="estreito" style="flex:0 1 180px">Data da venda<input type="date" id="venda-data" value="${f.data}"></label>
        <span style="align-self:center;color:var(--texto-2)">${D.valida(f.data) ? D.diaSemana(f.data) : ''}</span>
        <label>Cliente (opcional)<input type="text" id="venda-cliente" maxlength="60" value="${esc(f.cliente)}" placeholder="Ex.: Maria"></label></div>`;
    if (!linhas.length) return h + `<div class="vazio">Nenhuma sobremesa ativa. Cadastre ou ative produtos em <a href="#" data-aba-ir="produtos">Produtos e Sobremesas</a>.</div></div>`;
    h += `<div class="itens-venda">${linhas.map((l) => {
      const ofs = l.ofertas.length ? `<small class="ofertas-prod">Ofertas: ${l.ofertas.map((o) => `${o.qtd} por ${moeda(o.preco)}`).join(' · ')}</small>` : '';
      const attrs = `data-ofertas="${esc(JSON.stringify(l.ofertas))}" data-oferta-fixa="${l.ofertaFixa ? esc(JSON.stringify(l.ofertaFixa)) : ''}"`;
      return linhaItemHTML(l, attrs, ofs, 'Desconto extra (opcional)');
    }).join('')}</div>
      <div class="total-dia" id="total-dia"></div>
      <label style="margin-top:12px">Observação da venda (opcional)<input type="text" id="venda-obs" maxlength="200" value="${esc(f.obs)}" placeholder="Ex.: encomenda, pagou no Pix"></label>
      <div class="acoes"><button class="btn primario" data-acao="salvar-pedido">${ped ? 'Salvar alterações' : 'Registrar venda'}</button>
        ${ped ? `<button class="btn" data-acao="cancelar-pedido">Cancelar edição</button><button class="btn perigo" data-acao="excluir-pedido" data-id="${ped.id}">Excluir esta venda</button>` : ''}
        <small>Preencha só a quantidade dos produtos que o cliente levou.</small></div>
      <p class="msg" id="msg-venda"></p></div>`;
    return h;
  }
  /** Edição de um registro antigo "total do dia" (de antes das vendas por cliente). Nada é convertido sozinho. */
  function formDiaLegado(data) {
    const linhas = loja.linhasRegistro(data);
    return `<div class="cartao" id="form-venda" data-modo="dia"><div class="cartao-cab"><h2>Editar registro antigo — ${D.br(data)} (${D.diaSemana(data)})</h2>
      <span class="tag edit">Total do dia, do modelo anterior</span></div>
      <p class="nota" style="margin:-4px 0 12px">Este registro foi feito no modelo antigo (total do dia por produto). Ele continua valendo e pode ser corrigido aqui. Ofertas por quantidade não se aplicam a ele.</p>
      <div class="itens-venda">${linhas.map((l) => linhaItemHTML(l, '', '', 'Desconto (opcional)')).join('')}</div>
      <div class="total-dia" id="total-dia"></div>
      <div class="acoes"><button class="btn primario" data-acao="salvar-dia">Salvar registro do dia</button><button class="btn" data-acao="cancelar-legado">Cancelar</button>
        <button class="btn perigo" data-acao="excluir-dia" data-data="${data}">Excluir registro deste dia</button>
        <small>Para tirar um produto do dia, deixe a quantidade vazia ou 0.</small></div>
      <p class="msg" id="msg-venda"></p></div>`;
  }
  function historicoVendas() {
    const per = resolverPeriodo(estado.periodos.historico);
    const semanas = loja.resumoAgrupado(per.ini, per.fim, null, 'semana').reverse();
    let h = `<div class="cartao"><div class="cartao-cab"><h2>Histórico de vendas</h2></div><div class="filtros" style="padding:0;border:0;box-shadow:none;background:transparent">${periodoHTML('historico')}</div>`;
    if (!semanas.length) h += `<div class="vazio">Nenhuma venda neste período.</div>`;
    semanas.forEach((s) => {
      const dias = loja.resumoAgrupado(s.ini, s.fim, null, 'dia').filter((d) => d.chave >= per.ini && d.chave <= per.fim).reverse();
      h += `<div class="semana-bloco"><div class="cab"><h3>${esc(s.rotulo)}</h3><small>Total da semana: ${s.total.qtd} un. · bruto ${moeda(s.total.bruto)} · líquido ${moeda(s.total.liq)} · lucro ${moeda(s.total.lucro)}</small></div><div class="corpo">
        <h3 style="font-size:.85rem;color:var(--texto-2);margin-bottom:4px">Total da semana por produto</h3>${tabelaResumo(agSemanaNoPeriodo(s, per), '', 'Total da semana')}
        ${dias.map((d) => `<div class="dia-bloco"><div class="cab-dia"><h3>${esc(d.rotulo)}</h3><small>${d.total.qtd} un. · líquido ${moeda(d.total.liq)} · lucro ${moeda(d.total.lucro)}</small></div>${tabelaRegistrosDia(d.chave)}</div>`).join('')}
      </div></div>`;
    });
    return h + `</div>`;
  }
  function agSemanaNoPeriodo(s, per) {
    const ini = s.ini < per.ini ? per.ini : s.ini, fim = s.fim > per.fim ? per.fim : s.fim;
    return loja.resumo(ini, fim, null);
  }
  const horaDe = (iso) => { const t = new Date(iso); return isNaN(t) ? '' : t.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
  /** Tabela com cada registro de venda do dia (uma linha por venda). */
  function tabelaRegistrosDia(data) {
    const regs = loja.registrosDoDia(data);
    const linhas = regs.map((r) => {
      const a = CF.agregar(r.itens).total;
      const of = r2(r.itens.reduce((s, i) => s + (i.descOferta || 0), 0));
      const quem = r.tipo === 'dia' ? '<span class="tag">Total do dia</span>' : `${horaDe(r.criadoEm)}${r.cliente ? ' · <b>' + esc(r.cliente) + '</b>' : ''}`;
      const ofertas = r.itens.filter((i) => i.ofertaTexto).map((i) => `${esc(i.nome)}: ${esc(i.ofertaTexto)}`).join('; ');
      const acoes = r.tipo === 'dia'
        ? `<button class="btn peq" data-acao="editar-dia" data-data="${data}">Editar</button><button class="btn peq perigo" data-acao="excluir-dia" data-data="${data}">Excluir</button>`
        : `<button class="btn peq" data-acao="editar-pedido" data-id="${r.id}">Editar</button><button class="btn peq perigo" data-acao="excluir-pedido" data-id="${r.id}">Excluir</button>`;
      return `<tr><td>${quem}</td><td class="nome">${itensTexto(r.itens)}${ofertas ? `<small style="display:block">Oferta: ${ofertas}</small>` : ''}${r.obs ? `<small style="display:block">${esc(r.obs)}</small>` : ''}</td><td class="n">${a.qtd}</td><td class="n">${moeda(a.bruto)}</td><td class="n">${moeda(a.desc)}${of > 0 ? ' <small>(oferta)</small>' : ''}</td><td class="n">${moeda(a.liq)}</td><td class="n${sinal(a.lucro)}">${moeda(a.lucro)}</td><td><span class="acoes" style="margin:0;flex-wrap:nowrap">${acoes}</span></td></tr>`;
    }).join('');
    const t = CF.agregar(regs.flatMap((r) => r.itens)).total;
    return `<div class="tabela-wrap"><table class="tab tab-registros"><thead><tr><th>Venda</th><th>Itens</th><th class="n">Qtd</th><th class="n">Preço normal</th><th class="n">Descontos</th><th class="n">Recebido</th><th class="n">Lucro</th><th>Ações</th></tr></thead><tbody>${linhas}</tbody>
      <tfoot><tr><td colspan="2">Total do dia</td><td class="n">${t.qtd}</td><td class="n">${moeda(t.bruto)}</td><td class="n">${moeda(t.desc)}</td><td class="n">${moeda(t.liq)}</td><td class="n${sinal(t.lucro)}">${moeda(t.lucro)}</td><td></td></tr></tfoot></table></div>`;
  }
  function lerLinhasVenda() {
    return $$('#form-venda .item-venda').map((el) => ({
      produtoId: el.dataset.produto,
      qtd: $('.in-qtd', el).value,
      descTipo: $('.in-desc-tipo', el).value,
      descValor: $('.in-desc-valor', el).value,
      taxa: $('.in-taxa', el).value,
    }));
  }
  function atualizarPrevia() {
    const form = $('#form-venda'); if (!form) return true;
    const modoPedido = form.dataset.modo === 'pedido';
    const tot = { qtd: 0, bruto: 0, desc: 0, taxa: 0, liq: 0, custo: 0, lucro: 0 };
    let algumErro = false;
    $$('.item-venda', form).forEach((el) => {
      const snap = { nome: el.dataset.nome, preco: Number(el.dataset.preco), custo: Number(el.dataset.custo) };
      const l = { qtd: $('.in-qtd', el).value, descTipo: $('.in-desc-tipo', el).value, descValor: $('.in-desc-valor', el).value, taxa: $('.in-taxa', el).value };
      $('.in-desc-valor', el).disabled = l.descTipo === 'nenhum';
      const erroEl = $('.erro-linha', el), ofEl = $('.oferta-linha', el), estEl = $('.aviso-estoque', el);
      try {
        const of = modoPedido ? CF.ofertaDaLinha(snap.preco, JSON.parse(el.dataset.ofertas || '[]'), el.dataset.ofertaFixa ? JSON.parse(el.dataset.ofertaFixa) : null, l.qtd) : undefined;
        const c = CF.calcLinha(snap, l, of);
        const r = CF.calcItem(Object.assign({}, snap, c));
        $('.c-bruto', el).textContent = moeda(r.bruto); $('.c-desc', el).textContent = moeda(r.desc);
        $('.c-liq', el).textContent = moeda(r.liq); $('.c-lucro', el).textContent = moeda(r.lucro);
        el.classList.toggle('tem-qtd', r.qtd > 0);
        erroEl.classList.remove('vis'); erroEl.textContent = '';
        const temOferta = c.descOferta > 0;
        ofEl.textContent = temOferta ? `Oferta aplicada: ${c.ofertaTexto}. Preço normal ${moeda(r.bruto)}, desconto de ${moeda(c.descOferta)}.` : '';
        ofEl.classList.toggle('vis', temOferta);
        const disp = el.dataset.estoque;
        const falta = disp !== undefined && disp !== '' && r.qtd > Number(disp);
        estEl.textContent = falta ? `Atenção: o estoque mostra só ${disp} disponível(is). A venda pode ser registrada mesmo assim.` : '';
        estEl.classList.toggle('vis', falta);
        Object.keys(tot).forEach((k) => (tot[k] = r2(tot[k] + r[k])));
      } catch (e) {
        algumErro = true; erroEl.textContent = e.message; erroEl.classList.add('vis');
        ofEl.classList.remove('vis'); estEl.classList.remove('vis');
        ['.c-bruto', '.c-desc', '.c-liq', '.c-lucro'].forEach((s) => ($(s, el).textContent = '—'));
      }
    });
    const td = $('#total-dia');
    if (td) td.innerHTML = [[modoPedido ? 'Total da venda: quantidade' : 'Total do dia: quantidade', tot.qtd + ' un.'], ['Preço normal (bruto)', moeda(tot.bruto)], ['Descontos', moeda(tot.desc)], ['Taxas', moeda(tot.taxa)], [modoPedido ? 'Cliente paga (líquido)' : 'Fat. líquido', moeda(tot.liq)], ['Custo total', moeda(tot.custo)], ['Lucro', moeda(tot.lucro)]].map(([r, v]) => `<span>${r}<b>${v}</b></span>`).join('');
    return !algumErro;
  }
  function limparFormVenda() {
    estado.editandoPedido = null; estado.editandoDiaLegado = null;
    estado.vendaForm = { data: D.valida(estado.vendaForm.data) ? estado.vendaForm.data : hoje, cliente: '', obs: '' };
    estado.vendaSuja = false;
  }

  /* ================= MÓDULO: PRODUTOS ================= */
  function abaProdutos() {
    const lista = loja.produtos();
    const nAtivos = lista.filter((p) => p.ativo).length;
    let h = `<div class="cartao"><div class="cartao-cab"><h2>Cadastrar sobremesa</h2></div>
      <form data-form="produto-novo" class="form-linha" autocomplete="off">
        <label>Nome<input type="text" name="nome" maxlength="60" placeholder="Ex.: Pudim" required></label>
        <label class="estreito">Preço de venda (R$)<input type="text" name="preco" inputmode="decimal" placeholder="0,00" required></label>
        <label class="estreito">Custo de produção (R$)<input type="text" name="custo" inputmode="decimal" placeholder="0,00" required></label>
        <button class="btn primario" type="submit">Cadastrar</button>
      </form><p class="msg" id="msg-produto"></p></div>`;
    h += `<div class="cartao"><div class="cartao-cab"><h2>Sobremesas cadastradas</h2><small>${lista.length} cadastrada(s) · ${nAtivos} ativa(s)</small></div>`;
    if (nAtivos > 5) h += `<p class="msg alerta">Você tem ${nAtivos} produtos ativos. Tudo continua funcionando, mas telas e PDF ficam mais legíveis com até 5 ativos ao mesmo tempo.</p>`;
    if (!lista.length) h += `<div class="vazio">Nenhuma sobremesa cadastrada ainda.</div>`;
    else h += `<div class="tabela-wrap"><table class="tab"><thead><tr><th>Produto</th><th class="n">Preço de venda</th><th class="n">Custo</th><th class="n">Lucro por unidade</th><th>Ofertas</th><th>Situação</th><th class="n">Unid. vendidas</th><th>Ações</th></tr></thead><tbody>
      ${lista.map((p) => estado.editandoProduto === p.id ? `<tr data-produto="${p.id}"><td colspan="8"><form data-form="produto-editar" data-id="${p.id}" class="form-linha" autocomplete="off">
          <label>Nome<input type="text" name="nome" maxlength="60" value="${esc(p.nome)}"></label>
          <label class="estreito">Preço de venda (R$)<input type="text" name="preco" inputmode="decimal" value="${valorInput(p.preco)}"></label>
          <label class="estreito">Custo (R$)<input type="text" name="custo" inputmode="decimal" value="${valorInput(p.custo)}"></label>
          <button class="btn primario" type="submit">Salvar</button><button class="btn" type="button" data-acao="cancelar-produto">Cancelar</button></form>
          <p class="nota">Os novos valores valem só para vendas registradas daqui para frente. Vendas já registradas mantêm nome, preço e custo da época.</p></td></tr>`
        : `<tr data-produto="${p.id}"><td class="nome">${ponto(p.id)}<b>${esc(p.nome)}</b></td><td class="n">${moeda(p.preco)}</td><td class="n">${moeda(p.custo)}</td><td class="n${sinal(p.preco - p.custo)}">${moeda(p.preco - p.custo)}</td>
          <td class="nome">${p.ofertas.filter((o) => o.ativo).map((o) => `${o.qtd} por ${moeda(o.preco)}`).join('<br>') || '<small>—</small>'}</td>
          <td><span class="tag ${p.ativo ? 'ativo' : ''}">${p.ativo ? 'Ativo' : 'Desativado'}</span></td><td class="n">${loja.qtdVendida(p.id)}</td>
          <td><span class="acoes" style="margin:0;flex-wrap:nowrap"><button class="btn peq" data-acao="editar-produto" data-id="${p.id}">Editar</button><button class="btn peq" data-acao="ver-ofertas" data-id="${p.id}" aria-pressed="${estado.ofertasProduto === p.id}">Ofertas</button><button class="btn peq" data-acao="alternar-produto" data-id="${p.id}">${p.ativo ? 'Desativar' : 'Ativar'}</button><button class="btn peq perigo" data-acao="excluir-produto" data-id="${p.id}">Excluir</button></span></td></tr>`).join('')}
      </tbody></table></div>
      <p class="nota">Produto desativado não aparece no registro de novas vendas, mas continua no histórico, nos relatórios e nos PDFs. Só é possível excluir um produto que nunca foi vendido.</p>`;
    h += `</div>`;
    const po = estado.ofertasProduto ? loja.produto(estado.ofertasProduto) : null;
    if (po) h += cartaoOfertas(po);
    return h;
  }
  /** Ofertas e preços por quantidade de um produto. */
  function cartaoOfertas(p) {
    const lista = [...p.ofertas].sort((a, c) => a.qtd - c.qtd);
    let h = `<div class="cartao" id="cartao-ofertas"><div class="cartao-cab"><h2>Ofertas e preços por quantidade — ${ponto(p.id)}${esc(p.nome)}</h2><button class="btn peq" data-acao="fechar-ofertas">Fechar</button></div>
      <p class="nota" style="margin:-4px 0 12px">Preço normal: ${moeda(p.preco)} por unidade. Cadastre o preço TOTAL que o cliente paga por uma quantidade. Exemplo: 2 unidades por R$ 25,00.</p>`;
    if (!lista.length) h += `<div class="vazio">Nenhuma oferta cadastrada. Este produto é vendido sempre pelo preço normal.</div>`;
    else h += `<div class="tabela-wrap"><table class="tab tab-ofertas"><thead><tr><th class="n">Quantidade</th><th class="n">Preço da oferta</th><th class="n">Preço normal</th><th class="n">Desconto</th><th>Situação</th><th>Ações</th></tr></thead><tbody>
      ${lista.map((o) => estado.editandoOferta === o.id
        ? `<tr><td colspan="6"><form data-form="oferta" data-produto="${p.id}" data-id="${o.id}" class="form-linha" autocomplete="off">
            <label class="estreito">Quantidade<input type="number" name="qtd" min="1" step="1" value="${o.qtd}"></label>
            <label class="estreito">Preço total (R$)<input type="text" name="preco" inputmode="decimal" value="${valorInput(o.preco)}"></label>
            <button class="btn primario" type="submit">Salvar</button><button class="btn" type="button" data-acao="cancelar-oferta">Cancelar</button></form></td></tr>`
        : `<tr><td class="n">${o.qtd} un.</td><td class="n"><b>${moeda(o.preco)}</b></td><td class="n">${moeda(r2(o.qtd * p.preco))}</td><td class="n">${moeda(r2(o.qtd * p.preco - o.preco))}</td>
          <td><span class="tag ${o.ativo ? 'ativo' : ''}">${o.ativo ? 'Ativa' : 'Desativada'}</span></td>
          <td><span class="acoes" style="margin:0;flex-wrap:nowrap"><button class="btn peq" data-acao="editar-oferta" data-id="${o.id}">Editar</button><button class="btn peq" data-acao="alternar-oferta" data-id="${o.id}">${o.ativo ? 'Desativar' : 'Ativar'}</button><button class="btn peq perigo" data-acao="excluir-oferta" data-id="${o.id}">Excluir</button></span></td></tr>`).join('')}
      </tbody></table></div>`;
    h += `<form data-form="oferta" data-produto="${p.id}" class="form-linha" autocomplete="off" style="margin-top:12px">
        <label class="estreito">Quantidade<input type="number" name="qtd" min="1" step="1" placeholder="2"></label>
        <label class="estreito">Preço total (R$)<input type="text" name="preco" inputmode="decimal" placeholder="25,00"></label>
        <button class="btn primario" type="submit">Adicionar oferta</button></form><p class="msg" id="msg-oferta"></p>
      <p class="nota">Na venda, a oferta entra sozinha quando a quantidade bate. Para quantidades maiores, o sistema combina as ofertas do jeito mais barato para o cliente (exemplo: 5 unidades = oferta de 3 + oferta de 2). Editar, desativar ou excluir uma oferta não muda vendas já registradas.</p></div>`;
    return h;
  }

  /* ================= MÓDULO: RELATÓRIOS ================= */
  function abaRelatorios() {
    const per = resolverPeriodo(estado.periodos.relatorio);
    const todos = loja.produtos();
    const sel = estado.filtroProdutos; // null = todos
    const ids = sel ? sel.filter((id) => todos.some((p) => p.id === id)) : null;
    let h = `<div class="filtros">${periodoHTML('relatorio')}
      <label>Detalhar por<select data-campo-rel="agrup">${[['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês']].map(([v, n]) => `<option value="${v}"${estado.agrup === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <div style="flex-basis:100%"><div style="font-size:.82rem;color:var(--texto-2);font-weight:500;margin-bottom:5px">Produtos</div><div class="chips">
        <label class="chip"><input type="checkbox" data-filtro-prod="__todos" ${!ids ? 'checked' : ''}>Todos</label>
        ${todos.map((p) => `<label class="chip ${p.ativo ? '' : 'inativo'}"><input type="checkbox" data-filtro-prod="${p.id}" ${!ids || ids.includes(p.id) ? 'checked' : ''}>${ponto(p.id)}${esc(p.nome)}${p.ativo ? '' : ' (desativado)'}</label>`).join('')}
      </div></div></div>`;
    const ag = loja.resumo(per.ini, per.fim, ids);
    h += `<div class="cartao"><div class="cartao-cab"><h2>Resumo por produto — ${esc(per.rotulo)}</h2><small>${ids ? ids.length + ' produto(s) selecionado(s)' : 'Todos os produtos'}</small></div>${tabelaResumo(ag, 'tab-resumo')}</div>`;
    const grupos = loja.resumoAgrupado(per.ini, per.fim, ids, estado.agrup);
    h += `<div class="cartao"><div class="cartao-cab"><h2>Detalhamento por ${{ dia: 'dia', semana: 'semana', mes: 'mês' }[estado.agrup]}</h2></div>`;
    if (!grupos.length) h += `<div class="vazio">Nenhuma venda encontrada para este filtro.</div>`;
    else {
      const cols = (p) => `<td class="n">${p.qtd}</td><td class="n">${moeda(p.bruto)}</td><td class="n">${moeda(p.desc)}</td><td class="n">${moeda(p.taxa)}</td><td class="n">${moeda(p.liq)}</td><td class="n">${moeda(p.custo)}</td><td class="n${sinal(p.lucro)}">${moeda(p.lucro)}</td>`;
      h += `<div class="tabela-wrap"><table class="tab tab-detalhe"><thead><tr><th>Produto</th><th class="n">Qtd</th><th class="n">Fat. bruto</th><th class="n">Descontos</th><th class="n">Taxas</th><th class="n">Fat. líquido</th><th class="n">Custo total</th><th class="n">Lucro líquido</th></tr></thead><tbody>
        ${grupos.map((g) => `<tr class="grupo"><td colspan="8">${esc(g.rotulo)}</td></tr>${g.porProduto.map((p) => `<tr><td class="nome">${ponto(p.produtoId)}${esc(p.nome)}</td>${cols(p)}</tr>`).join('')}<tr class="subtotal"><td>Total</td>${cols(g.total)}</tr>`).join('')}
        </tbody><tfoot><tr><td>Total consolidado</td>${cols(ag.total)}</tr></tfoot></table></div>`;
    }
    return h + `<p class="nota">Diárias são registradas à parte e não entram nos relatórios de vendas.</p></div>`;
  }

  /* ================= MÓDULO: FECHAMENTO E PDF ================= */
  function abaFechamento() {
    const per = resolverPeriodo(estado.periodos.fechamento);
    const completo = estado.modeloPDF === 'completo';
    return `<div class="filtros">${periodoHTML('fechamento')}</div>
      ${cartaoAjustes(per)}
      <div class="cartao"><div class="cartao-cab"><h2>Gerar PDF</h2>
        <div class="alterna" role="group" aria-label="Modelo do PDF"><button data-acao="modelo-pdf" data-v="completo" aria-pressed="${completo}">PDF de fechamento</button><button data-acao="modelo-pdf" data-v="simples" aria-pressed="${!completo}">PDF simples</button></div></div>
        <p class="nota" style="margin:-4px 0 12px">${completo
          ? 'PDF de fechamento: vendas, abatimentos de produtos, abatimentos em dinheiro e o TOTAL a receber. Não mostra lucro nem custos.'
          : 'PDF simples: mostra só o faturamento bruto das vendas (com desconto e taxa), sem os abatimentos.'}</p>
        <label style="margin-bottom:12px">Observação (opcional)<textarea id="observacao" maxlength="1000" placeholder="Ex.: vendas da feira do bairro, sábado e domingo.">${esc(estado.observacao)}</textarea></label>
        <div class="acoes" style="margin-top:0;gap:18px">
          <label class="interruptor"><input type="checkbox" id="incluir-diarias" ${estado.incluirDiarias ? 'checked' : ''}><span class="trilho"></span>Incluir diárias no PDF</label>
          <button class="btn primario" data-acao="gerar-pdf" ${per.dias && !per.dias.length ? 'disabled' : ''}>Gerar PDF</button>
        </div>
        <p class="nota">A observação aparece no PDF apenas se estiver preenchida. Na janela que abrir, escolha "Salvar como PDF". O botão de diárias volta a ficar desligado depois de cada PDF gerado. Finanças pessoais nunca aparecem no PDF.</p></div>
      <div class="folha-wrap"><div class="folha" id="previa">${loja.htmlFechamento(per, estado.incluirDiarias, estado.observacao, estado.modeloPDF)}</div></div>`;
  }

  /* ---------- ajustes do fechamento: abatimentos ---------- */
  const MOTIVOS_ABAT_QTD = { consumo: 'Consumo próprio', perdido: 'Produto perdido', danificado: 'Produto danificado', outros: 'Outros' };
  /** Data sugerida para um abatimento: o último dia do fechamento (ou hoje, se o período incluir hoje). */
  function dataPadraoAbat(per) {
    if (per.dias && per.dias.length) return per.dias[per.dias.length - 1];
    if (per.fim === '9999-12-31') return hoje;
    return per.fim < hoje ? per.fim : per.ini > hoje ? per.ini : hoje;
  }
  function cartaoAjustes(per) {
    const r = loja.resumoReceber(per);
    const ed = estado.abat.edit;
    const edQ = ed && ed.tipo === 'qtd' ? loja.baixa(ed.origem, ed.id) : null;
    const edV = ed && ed.tipo === 'valor' ? loja.abatValor(ed.id) : null;
    const rq = !edQ && estado.abat.rascunho && estado.abat.rascunho.tipo === 'quantidade' ? estado.abat.rascunho : null;
    const rv = !edV && estado.abat.rascunho && estado.abat.rascunho.tipo === 'valor' ? estado.abat.rascunho : null;
    const dp = dataPadraoAbat(per);
    const prods = loja.ativos();
    if (edQ && !prods.some((p) => p.id === edQ.produtoId) && loja.produto(edQ.produtoId)) prods.push(loja.produto(edQ.produtoId));
    const motivoQ = edQ ? (ed.origem === 'consumo' ? 'consumo' : edQ.motivo) : rq ? rq.motivo : '';
    const motivosQ = Object.assign({}, MOTIVOS_ABAT_QTD, motivoQ && !MOTIVOS_ABAT_QTD[motivoQ] ? { [motivoQ]: CF.MOTIVOS_PERDA[motivoQ] || motivoQ } : {});
    const prodSel = edQ ? edQ.produtoId : rq ? rq.produtoId : '';
    const sug = estado.abat.sugestao;
    let h = `<div class="cartao" id="cartao-ajustes"><div class="cartao-cab"><h2>Ajustes do fechamento (abatimentos)</h2><small>descontam do TOTAL a receber</small></div>
      <div class="receber-resumo">
        <span>Vendidos<b>${r.qtdVendida} un.</b></span><span>Abatidos<b>${r.qtdAbatida} un.</b></span><span>Para pagamento<b>${r.qtdConsiderada} un.</b></span>
        <span>Valor dos produtos<b>${moeda(r.valorProdutos)}</b></span>
        ${r.descontosVendas ? `<span>Descontos nas vendas<b>− ${moeda(r.descontosVendas)}</b></span>` : ''}${r.taxas ? `<span>Taxas<b>− ${moeda(r.taxas)}</b></span>` : ''}
        <span>Abatimentos em dinheiro<b>− ${moeda(r.valorDinheiro)}</b></span>
        <span class="total">TOTAL A RECEBER<b id="total-receber">${moeda(r.total)}</b></span>
      </div>
      ${r.excesso.length ? `<p class="msg alerta">Atenção: há mais produtos abatidos do que vendidos neste período (${esc(r.excesso.join('; '))}). Confira os registros.</p>` : ''}
      <div class="abat-texto form-linha">
        <label>Escrever o que aconteceu (opcional)<input type="text" id="abat-texto" maxlength="160" value="${esc(estado.abat.texto)}" placeholder='Ex.: "Comi 1 bolo", "Perdi 2 bolos porque caíram", "Dei R$ 5,00 de desconto"'></label>
        <button class="btn" data-acao="abat-interpretar">Interpretar</button>
      </div>`;
    if (sug && sug.erro) h += `<p class="msg erro">${esc(sug.erro)}</p>`;
    else if (sug) {
      const valor = sug.tipo === 'valor' ? sug.valor : sug.produtoId ? sug.valor : null;
      h += `<div class="sugestao" id="sugestao"><div><b>Entendi:</b> ${esc(sug.explicacao)}</div>
        ${sug.tipo === 'quantidade' && sug.precisaProduto ? `<label style="max-width:320px;margin-top:8px">Produto<select id="sug-produto"><option value="">Escolha…</option>${loja.ativos().map((p) => `<option value="${p.id}">${esc(p.nome)} (${moeda(p.preco)})</option>`).join('')}</select></label>` : ''}
        <div class="sug-calc">Data: ${D.br(dp)} · TOTAL a receber: ${moeda(r.total)}${valor != null ? ` → <b>${moeda(r2(r.total - valor))}</b>` : ''}</div>
        <div class="acoes"><button class="btn primario" data-acao="abat-confirmar">Confirmar e registrar</button><button class="btn" data-acao="abat-corrigir">Corrigir nos campos</button><button class="btn" data-acao="abat-cancelar">Cancelar</button></div>
        <p class="nota">Nada é descontado sem você confirmar.</p></div>`;
    }
    h += `<div class="grade-2" style="margin-top:14px">
      <div class="sub-cartao" id="form-abat-qtd"><h3>${edQ ? 'Editar abatimento de produtos' : 'Abatimento de produtos'}</h3>
        <form data-form="abat-qtd" class="form-linha" autocomplete="off">
          <label class="estreito" style="flex:0 1 160px">Data<input type="date" name="data" value="${edQ ? edQ.data : dp}"></label>
          <label>Produto<select name="produtoId">${prods.map((p) => `<option value="${p.id}"${prodSel === p.id ? ' selected' : ''}>${esc(p.nome)} (${moeda(p.preco)})</option>`).join('')}</select></label>
          <label class="estreito">Quantidade<input type="number" name="qtd" min="1" step="1" value="${edQ ? edQ.qtd : rq ? rq.qtd : ''}" placeholder="1"></label>
          <label>Motivo<select name="motivo"><option value="">Escolha…</option>${Object.entries(motivosQ).map(([v, n]) => `<option value="${v}"${motivoQ === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
          <label>Observação (opcional)<input type="text" name="obs" maxlength="200" value="${esc(edQ ? edQ.obs || '' : rq ? rq.obs || '' : '')}"></label>
          <button class="btn primario" type="submit">${edQ ? 'Salvar alterações' : 'Registrar abatimento'}</button>${edQ ? '<button class="btn" type="button" data-acao="abat-cancelar-edicao">Cancelar</button>' : ''}
        </form><p class="msg" id="msg-abat-qtd"></p>
        <p class="nota">O valor é calculado pelo preço de venda do produto (quantidade × preço).</p></div>
      <div class="sub-cartao" id="form-abat-valor"><h3>${edV ? 'Editar abatimento em dinheiro' : 'Abatimento em dinheiro'}</h3>
        <form data-form="abat-valor" class="form-linha" autocomplete="off">
          <label class="estreito" style="flex:0 1 160px">Data<input type="date" name="data" value="${edV ? edV.data : dp}"></label>
          <label class="estreito">Valor (R$)<input type="text" name="valor" inputmode="decimal" value="${edV ? valorInput(edV.valor) : rv ? valorInput(rv.valor) : ''}" placeholder="0,00"></label>
          <label>Motivo<select name="motivo"><option value="">Escolha…</option>${Object.entries(CF.MOTIVOS_VALOR).map(([v, n]) => `<option value="${v}"${(edV ? edV.motivo : rv ? rv.motivo : '') === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
          <label>Observação (opcional)<input type="text" name="obs" maxlength="200" value="${esc(edV ? edV.obs || '' : rv ? rv.obs || '' : '')}"></label>
          <button class="btn primario" type="submit">${edV ? 'Salvar alterações' : 'Registrar abatimento'}</button>${edV ? '<button class="btn" type="button" data-acao="abat-cancelar-edicao">Cancelar</button>' : ''}
        </form><p class="msg" id="msg-abat-valor"></p>
        <p class="nota">Use para descontos especiais ou diferença de preço. Descontos já registrados na venda não precisam ser lançados aqui de novo.</p></div>
    </div>`;
    const linhas = r.prods.map((x) => ({ data: x.data, cri: x.criadoEm, tipo: 'Produtos', desc: `${esc(x.motivoNome)} · ${esc(x.nome)}${x.obs ? ` <small>(${esc(x.obs)})</small>` : ''}`, qtd: x.qtd, valor: x.valor, acao: `data-tipo="qtd" data-origem="${x.tipo}" data-id="${x.id}"` }))
      .concat(r.valores.map((x) => ({ data: x.data, cri: x.criadoEm, tipo: 'Dinheiro', desc: `${esc(CF.MOTIVOS_VALOR[x.motivo] || x.motivo)}${x.obs ? ` <small>(${esc(x.obs)})</small>` : ''}`, qtd: '', valor: x.valor, acao: `data-tipo="valor" data-id="${x.id}"` })))
      .sort((a, c) => a.data.localeCompare(c.data) || String(a.cri).localeCompare(String(c.cri)));
    h += `<h3 style="margin:16px 0 6px">Abatimentos deste fechamento</h3>${linhas.length ? `<div class="tabela-wrap"><table class="tab tab-abat"><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th class="n">Qtd</th><th class="n">Valor</th><th>Ações</th></tr></thead><tbody>
      ${linhas.map((l) => `<tr><td>${D.br(l.data)}</td><td>${l.tipo}</td><td class="nome">${l.desc}</td><td class="n">${l.qtd}</td><td class="n">${moeda(l.valor)}</td><td><span class="acoes" style="margin:0;flex-wrap:nowrap"><button class="btn peq" data-acao="abat-editar" ${l.acao}>Editar</button><button class="btn peq perigo" data-acao="abat-excluir" ${l.acao}>Excluir</button></span></td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="3">Total abatido</td><td class="n">${r.qtdAbatida}</td><td class="n">${moeda(r2(r.valorAbatido + r.valorDinheiro))}</td><td></td></tr></tfoot></table></div>`
      : `<div class="vazio">Nenhum abatimento neste fechamento.</div>`}
      <p class="nota">Só entram os abatimentos com data dentro do fechamento escolhido acima.</p></div>`;
    return h;
  }
  /** Grava um abatimento por quantidade. Consumo próprio e perdas usam os mesmos registros de sempre. */
  function salvarAbatQtd(d) {
    const ed = estado.abat.edit && estado.abat.edit.tipo === 'qtd' ? estado.abat.edit : null;
    if (!d.motivo) throw new CF.ErroValidacao('Escolha o motivo do abatimento.');
    const destino = d.motivo === 'consumo' ? 'consumo' : 'perda';
    const dados = { data: d.data, produtoId: d.produtoId, qtd: d.qtd, obs: d.obs, motivo: d.motivo };
    if (ed && ed.origem !== destino) { const x = loja.salvarBaixa(destino, dados); loja.excluirBaixa(ed.origem, ed.id); return x; }
    return loja.salvarBaixa(destino, dados, ed ? ed.id : null);
  }
  function avisoAbatimento(txt, data) {
    const per = resolverPeriodo(estado.periodos.fechamento);
    const dentro = data >= per.ini && data <= per.fim && (!per.dias || per.dias.includes(data));
    const r = loja.resumoReceber(per);
    aviso(`${txt} TOTAL a receber: ${moeda(r.total)}.${dentro ? '' : ` Atenção: a data ${D.br(data)} está fora do fechamento escolhido.`}`, !dentro);
  }
  function atualizarPreviaPDF() {
    const el = $('#previa'); if (!el) return;
    el.innerHTML = loja.htmlFechamento(resolverPeriodo(estado.periodos.fechamento), estado.incluirDiarias, estado.observacao, estado.modeloPDF);
  }
  function gerarPDF() {
    const per = resolverPeriodo(estado.periodos.fechamento);
    const area = $('#area-impressao');
    area.innerHTML = loja.htmlFechamento(per, estado.incluirDiarias, estado.observacao, estado.modeloPDF);
    const tituloAntigo = document.title;
    document.title = 'Fechamento de vendas - ' + (per.dias ? 'final de semana ' + (per.dias.length ? D.br(per.ini) + ' a ' + D.br(per.fim) : '') : per.rotulo).replace(/\//g, '-');
    try { window.print(); } finally {
      document.title = tituloAntigo;
      estado.incluirDiarias = false; // toda nova geração começa desligada
      render();
    }
  }

  /* ================= MÓDULOS: CONSUMO PRÓPRIO e PERDAS ================= */
  function abaBaixas(tipo) {
    const perda = tipo === 'perda';
    const chave = perda ? 'perdas' : 'consumo';
    const ed = estado.editandoBaixa[tipo] ? loja.baixa(tipo, estado.editandoBaixa[tipo]) : null;
    const prods = loja.ativos();
    if (ed && !prods.some((p) => p.id === ed.produtoId) && loja.produto(ed.produtoId)) prods.push(loja.produto(ed.produtoId));
    const per = resolverPeriodo(estado.periodos[chave]);
    const lista = loja.baixasPeriodo(tipo, per.ini, per.fim).reverse();
    const res = loja.resumoBaixas(lista);
    const titulo = perda ? 'Registro de perdas' : 'Consumo próprio';
    let h = `<div class="cartao"><div class="cartao-cab"><h2>${ed ? 'Editar registro' : titulo}</h2></div>
      <p class="nota" style="margin:-4px 0 12px">${perda
        ? 'Registre produtos que caíram, estragaram, venceram ou se danificaram. Perda não é venda: não entra no faturamento. O custo aparece separado, para você saber quanto perdeu.'
        : 'Registre quando você mesmo consome um produto. Consumo próprio não é venda: não entra no faturamento. O custo aparece separado.'}</p>`;
    if (!prods.length) h += `<div class="vazio">Nenhuma sobremesa ativa. Cadastre ou ative produtos em <a href="#" data-aba-ir="produtos">Produtos e Sobremesas</a>.</div>`;
    else h += `<form data-form="baixa" data-tipo="${tipo}" class="form-linha" autocomplete="off">
        <label class="estreito" style="flex:0 1 170px">Data<input type="date" name="data" value="${ed ? ed.data : hoje}"></label>
        <label>Produto<select name="produtoId">${prods.map((p) => `<option value="${p.id}"${ed && ed.produtoId === p.id ? ' selected' : ''}>${esc(p.nome)}${p.ativo ? '' : ' (desativado)'}</option>`).join('')}</select></label>
        <label class="estreito">Quantidade<input type="number" name="qtd" min="1" step="1" value="${ed ? ed.qtd : 1}"></label>
        ${perda ? `<label>Motivo<select name="motivo"><option value="">Escolha…</option>${Object.entries(CF.MOTIVOS_PERDA).map(([v, n]) => `<option value="${v}"${ed && ed.motivo === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
        <label>Observação (opcional)<input type="text" name="obs" maxlength="200" value="${ed ? esc(ed.obs || '') : ''}"></label>
        <button class="btn primario" type="submit">${ed ? 'Salvar alterações' : 'Confirmar registro'}</button>${ed ? `<button class="btn" type="button" data-acao="cancelar-baixa" data-tipo="${tipo}">Cancelar</button>` : ''}
      </form><p class="msg" id="msg-baixa"></p>`;
    h += `</div><div class="filtros">${periodoHTML(chave)}</div>`;
    h += `<div class="kpis secundarios">
      <div class="kpi"><div class="r">${perda ? 'Produtos perdidos' : 'Produtos consumidos'}</div><div class="v">${res.qtd} un.</div></div>
      <div class="kpi"><div class="r">${perda ? 'Dinheiro perdido (custo)' : 'Custo do consumo'}</div><div class="v">${moeda(res.custo)}</div></div>
      ${perda && res.porMotivo.length ? `<div class="kpi"><div class="r">Motivo mais comum</div><div class="v" style="font-size:1rem">${esc(res.porMotivo[0].nome)}</div><small>${res.porMotivo[0].qtd} un.</small></div>` : ''}
    </div>`;
    h += `<div class="cartao"><div class="cartao-cab"><h2>Histórico — ${esc(per.rotulo)}</h2></div>`;
    if (!lista.length) h += `<div class="vazio">Nenhum registro neste período.</div>`;
    else h += `<div class="tabela-wrap"><table class="tab tab-baixas"><thead><tr><th>Data</th><th>Produto</th>${perda ? '<th>Motivo</th>' : ''}<th class="n">Qtd</th><th class="n">Custo unit.</th><th class="n">Custo total</th><th>Observação</th><th>Ações</th></tr></thead><tbody>
      ${lista.map((x) => `<tr><td>${D.br(x.data)}</td><td class="nome">${ponto(x.produtoId)}${esc(x.nome)}</td>${perda ? `<td>${esc(CF.MOTIVOS_PERDA[x.motivo] || x.motivo)}</td>` : ''}<td class="n">${x.qtd}</td><td class="n">${moeda(x.custo)}</td><td class="n">${moeda(r2(x.qtd * x.custo))}</td><td class="nome">${esc(x.obs || '')}</td>
        <td><span class="acoes" style="margin:0;flex-wrap:nowrap"><button class="btn peq" data-acao="editar-baixa" data-tipo="${tipo}" data-id="${x.id}">Editar</button><button class="btn peq perigo" data-acao="excluir-baixa" data-tipo="${tipo}" data-id="${x.id}">Excluir</button></span></td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="${perda ? 3 : 2}">Total</td><td class="n">${res.qtd}</td><td></td><td class="n">${moeda(res.custo)}</td><td colspan="2"></td></tr></tfoot></table></div>`;
    if (perda && res.porMotivo.length > 1) h += `<p class="nota">Por motivo: ${res.porMotivo.map((m) => `${esc(m.nome)}: ${m.qtd} un. (${moeda(m.custo)})`).join(' · ')}</p>`;
    return h + `<p class="nota">O custo usado é o custo de produção cadastrado no momento do registro.</p></div>`;
  }

  /* ================= MÓDULO: DIÁRIAS ================= */
  function abaDiarias() {
    const per = resolverPeriodo(estado.periodos.diarias);
    const lista = loja.diariasPeriodo(per.ini, per.fim).reverse();
    const ed = estado.editandoDiaria ? loja.diaria(estado.editandoDiaria) : null;
    const total = r2(lista.reduce((s, x) => s + x.valor, 0));
    return `<div class="cartao"><div class="cartao-cab"><h2>${ed ? 'Editar diária' : 'Registrar diária'}</h2></div>
      <form data-form="diaria" class="form-linha" autocomplete="off">
        <label class="estreito" style="flex:0 1 170px">Data<input type="date" name="data" value="${ed ? ed.data : hoje}"></label>
        <label>Descrição<input type="text" name="descricao" maxlength="80" value="${ed ? esc(ed.descricao) : ''}" placeholder="Ex.: Diária no buffet"></label>
        <label class="estreito">Valor (R$)<input type="text" name="valor" inputmode="decimal" value="${ed ? valorInput(ed.valor) : ''}" placeholder="0,00"></label>
        <label>Observação (opcional)<input type="text" name="obs" maxlength="120" value="${ed ? esc(ed.obs || '') : ''}"></label>
        <button class="btn primario" type="submit">${ed ? 'Salvar alterações' : 'Registrar'}</button>${ed ? '<button class="btn" type="button" data-acao="cancelar-diaria">Cancelar</button>' : ''}
      </form><p class="msg" id="msg-diaria"></p>
      <p class="nota">As diárias ficam separadas das vendas: não entram no faturamento, custo ou lucro das sobremesas.</p></div>
      <div class="filtros">${periodoHTML('diarias')}</div>
      <div class="cartao"><div class="cartao-cab"><h2>Diárias — ${esc(per.rotulo)}</h2><b>Total: ${moeda(total)}</b></div>
      ${lista.length ? `<div class="tabela-wrap"><table class="tab"><thead><tr><th>Data</th><th>Descrição</th><th>Observação</th><th class="n">Valor</th><th>Ações</th></tr></thead><tbody>
        ${lista.map((x) => `<tr><td>${D.br(x.data)}</td><td class="nome">${esc(x.descricao)}</td><td class="nome">${esc(x.obs || '')}</td><td class="n">${moeda(x.valor)}</td><td><span class="acoes" style="margin:0;flex-wrap:nowrap"><button class="btn peq" data-acao="editar-diaria" data-id="${x.id}">Editar</button><button class="btn peq perigo" data-acao="excluir-diaria" data-id="${x.id}">Excluir</button></span></td></tr>`).join('')}
        </tbody><tfoot><tr><td colspan="3">Total</td><td class="n">${moeda(total)}</td><td></td></tr></tfoot></table></div>` : `<div class="vazio">Nenhuma diária neste período.</div>`}</div>`;
  }

  /* ================= MÓDULO: FINANÇAS PESSOAIS ================= */
  function abaPessoal() {
    const s = loja.resumoPessoal();
    const ed = estado.editandoLanc ? loja.lancamento(estado.editandoLanc) : null;
    const lista = [...loja.pessoal()].sort((a, c) => c.data.localeCompare(a.data));
    const k = (r, v) => `<div class="kpi"><div class="r">${r}</div><div class="v">${v}</div></div>`;
    return `<p class="msg alerta">Área privada: estes valores nunca aparecem no PDF, no Dashboard nem nos relatórios de vendas.</p>
      <div class="kpis">${k('Saldo pessoal', `<span class="${sinal(s.saldo)}">${moeda(s.saldo)}</span>`)}${k('Total investido', moeda(s.investido))}${k('Entradas', moeda(s.entradas))}${k('Saídas', moeda(s.saidas))}</div>
      <div class="cartao"><div class="cartao-cab"><h2>${ed ? 'Editar lançamento' : 'Novo lançamento'}</h2></div>
      <form data-form="pessoal" class="form-linha" autocomplete="off">
        <label class="estreito" style="flex:0 1 170px">Data<input type="date" name="data" value="${ed ? ed.data : hoje}"></label>
        <label class="estreito">Tipo<select name="tipo">${Object.entries(loja.TIPOS_PESSOAL).map(([v, n]) => `<option value="${v}"${ed && ed.tipo === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Descrição<input type="text" name="descricao" maxlength="80" value="${ed ? esc(ed.descricao) : ''}"></label>
        <label class="estreito">Valor (R$)<input type="text" name="valor" inputmode="decimal" value="${ed ? valorInput(ed.valor) : ''}" placeholder="0,00"></label>
        <button class="btn primario" type="submit">${ed ? 'Salvar' : 'Lançar'}</button>${ed ? '<button class="btn" type="button" data-acao="cancelar-lanc">Cancelar</button>' : ''}
      </form><p class="msg" id="msg-pessoal"></p></div>
      <div class="cartao"><h2 style="margin-bottom:10px">Lançamentos</h2>${lista.length ? `<div class="tabela-wrap"><table class="tab"><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th class="n">Valor</th><th>Ações</th></tr></thead><tbody>
        ${lista.map((x) => `<tr><td>${D.br(x.data)}</td><td>${loja.TIPOS_PESSOAL[x.tipo]}</td><td class="nome">${esc(x.descricao)}</td><td class="n">${moeda(x.valor)}</td><td><span class="acoes" style="margin:0;flex-wrap:nowrap"><button class="btn peq" data-acao="editar-lanc" data-id="${x.id}">Editar</button><button class="btn peq perigo" data-acao="excluir-lanc" data-id="${x.id}">Excluir</button></span></td></tr>`).join('')}
        </tbody></table></div>` : `<div class="vazio">Nenhum lançamento.</div>`}</div>`;
  }

  /* ================= MÓDULO: DADOS E BACKUP ================= */
  function abaDados() {
    const b = loja._base();
    const tam = new Blob([loja.exportar()]).size;
    return `<div class="cartao"><h2>Onde os dados ficam</h2>
      <p class="nota">Tudo é salvo automaticamente neste navegador, neste aparelho (armazenamento local). Os dados continuam lá depois de fechar o navegador ou reiniciar o computador ou o celular. Eles só se perdem se você limpar os dados de navegação deste site ou usar uma janela anônima. Por isso, faça um backup de vez em quando.</p>
      <p class="nota">Registros: ${b.produtos.length} produto(s), ${b.pedidos.length} venda(s) por cliente, ${b.vendas.length} dia(s) no registro antigo, ${b.consumos.length} consumo(s) próprio(s), ${b.perdas.length} perda(s), ${b.estoque.length} movimento(s) de estoque, ${b.diarias.length} diária(s), ${b.pessoal.length} lançamento(s) pessoal(is) · ${(tam / 1024).toFixed(1)} KB.</p>
      <div class="acoes"><button class="btn primario" data-acao="exportar">Baixar backup (.json)</button>
        <label class="btn" style="flex-direction:row;color:var(--texto);font-weight:550">Restaurar backup…<input type="file" id="arquivo-backup" accept=".json,application/json" hidden></label></div>
      <p class="nota">Restaurar substitui todos os dados atuais pelos do arquivo. Para passar os dados para outro aparelho, baixe o backup em um e restaure no outro.</p></div>`;
  }

  /* ---------- render ---------- */
  const ABAS = { dashboard: abaDashboard, vendas: abaVendas, perdas: () => abaBaixas('perda'), produtos: abaProdutos, relatorios: abaRelatorios, fechamento: abaFechamento, diarias: abaDiarias, pessoal: abaPessoal, dados: abaDados };
  function render() {
    $$('#menu button[data-aba]').forEach((b) => { if (b.dataset.aba === estado.aba) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    conteudo.innerHTML = `<div class="conteudo-limite">${ABAS[estado.aba]()}</div>`;
    if (estado.aba === 'dashboard') desenharGrafico();
    if (estado.aba === 'vendas') { atualizarPrevia(); estado.vendaSuja = false; }
  }
  function irPara(aba) {
    if (!ABAS[aba]) return;
    if (estado.aba === 'vendas' && estado.vendaSuja && !confirm('Há vendas digitadas e não salvas. Sair mesmo assim?')) return;
    if (estado.aba === 'vendas' && aba !== 'vendas') limparFormVenda();
    estado.aba = aba;
    if (aba === 'fechamento') estado.incluirDiarias = false;
    if (aba === 'dashboard') estado.dashMes = hoje.slice(0, 7); // ao abrir, sempre o mês atual
    estado.editandoProduto = estado.editandoDiaria = estado.editandoLanc = estado.editandoOferta = null;
    estado.editandoBaixa = { consumo: null, perda: null };
    estado.abat = { edit: null, sugestao: null, texto: '', rascunho: null };
    render(); window.scrollTo(0, 0);
  }
  /** Virada de dia/mês com o sistema aberto: o Dashboard passa sozinho para o novo mês. Nada é apagado. */
  function verificarVirada() {
    const novo = D.hoje();
    if (novo === hoje) return false;
    const mesAntigo = hoje.slice(0, 7);
    hoje = novo;
    if (estado.dashMes === mesAntigo) estado.dashMes = novo.slice(0, 7);
    if (estado.aba === 'dashboard') render();
    return true;
  }
  setInterval(verificarVirada, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) verificarVirada(); });
  window.__app = { render, irPara, estado, gerarPDF, alternarMenu, verificarVirada, resolverPeriodo };

  /* ---------- eventos do conteúdo ---------- */
  const lerFormVenda = () => ({ data: estado.vendaForm.data, cliente: ($('#venda-cliente') || {}).value || '', obs: ($('#venda-obs') || {}).value || '' });
  conteudo.addEventListener('click', (e) => {
    const ir = e.target.closest('[data-aba-ir]');
    if (ir) { e.preventDefault(); irPara(ir.dataset.abaIr); return; }
    const b = e.target.closest('[data-acao]'); if (!b || b.disabled) return;
    const a = b.dataset.acao, id = b.dataset.id;
    switch (a) {
      case 'per-ant': return navegarPeriodo(b.dataset.chave, -1);
      case 'per-prox': return navegarPeriodo(b.dataset.chave, 1);
      case 'evol': estado.evol = b.dataset.v; return render();
      case 'mes-ant': estado.dashMes = D.addMes(estado.dashMes, -1); return render();
      case 'mes-prox': if (estado.dashMes < hoje.slice(0, 7)) estado.dashMes = D.addMes(estado.dashMes, 1); return render();
      case 'mes-atual': estado.dashMes = hoje.slice(0, 7); return render();
      /* vendas por cliente */
      case 'salvar-pedido': {
        const msg = $('#msg-venda');
        const editando = !!estado.editandoPedido;
        const ped = tentar(() => loja.salvarPedido(lerFormVenda(), lerLinhasVenda(), estado.editandoPedido), msg);
        if (!ped) return;
        const t = CF.agregar(ped.itens).total;
        limparFormVenda(); estado.vendaForm.data = ped.data; render();
        aviso(`${editando ? 'Venda atualizada' : 'Venda registrada'}: ${t.qtd} un. · cliente paga ${moeda(t.liq)}${t.desc ? ` (desconto ${moeda(t.desc)})` : ''}.`);
        return;
      }
      case 'editar-pedido': {
        if (estado.vendaSuja && !confirm('Há vendas digitadas e não salvas. Descartar?')) return;
        const ped = loja.pedido(id); if (!ped) return;
        estado.editandoDiaLegado = null; estado.editandoPedido = id;
        estado.vendaForm = { data: ped.data, cliente: ped.cliente || '', obs: ped.obs || '' };
        render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return;
      }
      case 'cancelar-pedido': case 'cancelar-legado': limparFormVenda(); return render();
      case 'excluir-pedido': {
        const ped = loja.pedido(id); if (!ped) return;
        if (!confirm(`Excluir a venda de ${D.br(ped.data)}${ped.cliente ? ' (' + ped.cliente + ')' : ''}? Isso não pode ser desfeito.`)) return;
        loja.excluirPedido(id); if (estado.editandoPedido === id) limparFormVenda(); render(); aviso('Venda excluída.'); return;
      }
      /* registro antigo "total do dia" */
      case 'salvar-dia': {
        const data = estado.editandoDiaLegado; if (!data) return;
        const r = tentar(() => ({ v: loja.salvarDia(data, lerLinhasVenda()) }), $('#msg-venda'));
        if (r) { limparFormVenda(); render(); aviso(r.v ? `Registro de ${D.br(data)} salvo.` : `Registro de ${D.br(data)} removido (nenhuma quantidade).`); }
        return;
      }
      case 'excluir-dia': {
        const data = b.dataset.data;
        if (!confirm(`Excluir o registro "total do dia" de ${D.br(data)}? As vendas por cliente desse dia continuam. Isso não pode ser desfeito.`)) return;
        tentar(() => loja.excluirDia(data)); if (estado.editandoDiaLegado === data) limparFormVenda(); estado.vendaSuja = false; render(); aviso('Registro do dia excluído.'); return;
      }
      case 'editar-dia': {
        if (estado.vendaSuja && !confirm('Há vendas digitadas e não salvas. Descartar?')) return;
        estado.editandoPedido = null; estado.editandoDiaLegado = b.dataset.data; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return;
      }
      /* produtos e ofertas */
      case 'editar-produto': estado.editandoProduto = id; return render();
      case 'cancelar-produto': estado.editandoProduto = null; return render();
      case 'alternar-produto': { const p = loja.produto(id); if (tentar(() => loja.definirAtivo(id, !p.ativo))) { render(); aviso(p.ativo ? `"${p.nome}" ativado.` : `"${p.nome}" desativado. Ele continua no histórico e nos relatórios.`); } return; }
      case 'excluir-produto': {
        const p = loja.produto(id);
        if (loja.temVendas(id)) { tentar(() => loja.excluirProduto(id)); return; }
        if (!confirm(`Excluir "${p.nome}"? Ele nunca foi vendido, então nada do histórico será afetado.`)) return;
        if (tentar(() => (loja.excluirProduto(id), true))) { if (estado.ofertasProduto === id) estado.ofertasProduto = null; render(); aviso('Produto excluído.'); }
        return;
      }
      case 'ver-ofertas': estado.ofertasProduto = estado.ofertasProduto === id ? null : id; estado.editandoOferta = null; render(); { const c = $('#cartao-ofertas'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); } return;
      case 'fechar-ofertas': estado.ofertasProduto = null; estado.editandoOferta = null; return render();
      case 'editar-oferta': estado.editandoOferta = id; return render();
      case 'cancelar-oferta': estado.editandoOferta = null; return render();
      case 'alternar-oferta': { const p = loja.produto(estado.ofertasProduto); const o = p && p.ofertas.find((x) => x.id === id); if (o && tentar(() => loja.definirOfertaAtiva(p.id, id, !o.ativo))) { render(); aviso(o.ativo ? 'Oferta ativada.' : 'Oferta desativada. Vendas já registradas não mudam.'); } return; }
      case 'excluir-oferta': { const pid = estado.ofertasProduto; if (pid && confirm('Excluir esta oferta? Vendas já registradas não mudam.')) { tentar(() => loja.excluirOferta(pid, id)); render(); aviso('Oferta excluída.'); } return; }
      /* consumo próprio e perdas */
      case 'editar-baixa': estado.editandoBaixa[b.dataset.tipo] = id; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return;
      case 'cancelar-baixa': estado.editandoBaixa[b.dataset.tipo] = null; return render();
      case 'excluir-baixa': if (confirm('Excluir este registro?')) { loja.excluirBaixa(b.dataset.tipo, id); if (estado.editandoBaixa[b.dataset.tipo] === id) estado.editandoBaixa[b.dataset.tipo] = null; render(); aviso('Registro excluído.'); } return;
      /* estoque */
      /* ajustes do fechamento */
      case 'abat-interpretar': {
        const txt = ($('#abat-texto') || {}).value || '';
        estado.abat.texto = txt; estado.abat.sugestao = CF.interpretarAbatimento(txt, loja.ativos()); estado.abat.edit = null;
        render(); const sg = $('#sugestao'); if (sg) sg.scrollIntoView({ block: 'nearest' }); return;
      }
      case 'abat-confirmar': {
        const sg = estado.abat.sugestao; if (!sg || sg.erro) return;
        const data = dataPadraoAbat(resolverPeriodo(estado.periodos.fechamento));
        const obs = estado.abat.texto.trim().slice(0, 200);
        let x;
        if (sg.tipo === 'valor') x = tentar(() => loja.salvarAbatValor({ data, valor: sg.valor, motivo: sg.motivo, obs }));
        else {
          const pid = sg.produtoId || ($('#sug-produto') || {}).value;
          if (!pid) { aviso('Escolha o produto antes de confirmar.', true); return; }
          x = tentar(() => salvarAbatQtd({ data, produtoId: pid, qtd: sg.qtd, motivo: sg.motivo, obs }));
        }
        if (x) { estado.abat = { edit: null, sugestao: null, texto: '', rascunho: null }; render(); avisoAbatimento('Abatimento registrado.', x.data); }
        return;
      }
      case 'abat-corrigir': {
        const sg = estado.abat.sugestao; if (!sg || sg.erro) return;
        estado.abat.rascunho = Object.assign({}, sg, { produtoId: sg.produtoId || ($('#sug-produto') || {}).value || '', obs: estado.abat.texto.trim().slice(0, 200) });
        estado.abat.sugestao = null; estado.abat.edit = null; render();
        const alvo = $(sg.tipo === 'valor' ? '#form-abat-valor' : '#form-abat-qtd'); if (alvo) alvo.scrollIntoView({ block: 'center' }); return;
      }
      case 'abat-cancelar': estado.abat.sugestao = null; return render();
      case 'abat-cancelar-edicao': estado.abat.edit = null; estado.abat.rascunho = null; return render();
      case 'abat-editar': {
        estado.abat.edit = b.dataset.tipo === 'qtd' ? { tipo: 'qtd', origem: b.dataset.origem, id } : { tipo: 'valor', id };
        estado.abat.sugestao = null; estado.abat.rascunho = null; render();
        const alvo = $(b.dataset.tipo === 'qtd' ? '#form-abat-qtd' : '#form-abat-valor'); if (alvo) alvo.scrollIntoView({ block: 'center' }); return;
      }
      case 'abat-excluir': {
        if (!confirm('Excluir este abatimento? O TOTAL a receber será recalculado.')) return;
        if (b.dataset.tipo === 'qtd') loja.excluirBaixa(b.dataset.origem, id); else loja.excluirAbatValor(id);
        estado.abat.edit = null; render(); aviso(`Abatimento excluído. TOTAL a receber: ${moeda(loja.resumoReceber(resolverPeriodo(estado.periodos.fechamento)).total)}.`); return;
      }
      /* fechamento */
      case 'modelo-pdf': estado.modeloPDF = b.dataset.v === 'simples' ? 'simples' : 'completo'; return render();
      case 'gerar-pdf': return gerarPDF();
      case 'editar-diaria': estado.editandoDiaria = id; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return;
      case 'cancelar-diaria': estado.editandoDiaria = null; return render();
      case 'excluir-diaria': if (confirm('Excluir esta diária?')) { loja.excluirDiaria(id); render(); } return;
      case 'editar-lanc': estado.editandoLanc = id; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return;
      case 'cancelar-lanc': estado.editandoLanc = null; return render();
      case 'excluir-lanc': if (confirm('Excluir este lançamento?')) { loja.excluirLancamento(id); render(); } return;
      case 'exportar': {
        const blob = new Blob([loja.exportar()], { type: 'application/json' });
        const url = URL.createObjectURL(blob); const lnk = document.createElement('a');
        lnk.href = url; lnk.download = `backup-financas-${hoje}.json`; document.body.appendChild(lnk); lnk.click(); lnk.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000); return;
      }
    }
  });

  conteudo.addEventListener('submit', (e) => {
    const f = e.target.closest('form[data-form]'); if (!f) return;
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f).entries());
    const tipo = f.dataset.form;
    if (tipo === 'produto-novo') {
      const p = tentar(() => loja.criarProduto(d), $('#msg-produto'));
      if (p) { render(); aviso(`"${p.nome}" cadastrado. Ele já aparece no registro de vendas.`); }
    } else if (tipo === 'produto-editar') {
      const p = tentar(() => loja.editarProduto(f.dataset.id, d));
      if (p) { estado.editandoProduto = null; render(); aviso(`"${p.nome}" atualizado. Vendas anteriores não mudaram.`); }
    } else if (tipo === 'oferta') {
      const o = tentar(() => loja.salvarOferta(f.dataset.produto, d, f.dataset.id || null), f.dataset.id ? null : $('#msg-oferta'));
      if (o) { estado.editandoOferta = null; render(); aviso(`Oferta salva: ${o.qtd} por ${moeda(o.preco)}.`); }
    } else if (tipo === 'baixa') {
      const t = f.dataset.tipo;
      const x = tentar(() => loja.salvarBaixa(t, d, estado.editandoBaixa[t]), $('#msg-baixa'));
      if (x) {
        estado.editandoBaixa[t] = null; render();
        aviso(`${t === 'perda' ? 'Perda' : 'Consumo próprio'} registrado: ${x.qtd} × ${x.nome} (custo ${moeda(r2(x.qtd * x.custo))}).`);
      }
    } else if (tipo === 'abat-qtd') {
      const x = tentar(() => salvarAbatQtd(d), $('#msg-abat-qtd'));
      if (x) { const ed = !!estado.abat.edit; estado.abat.edit = null; estado.abat.rascunho = null; render(); avisoAbatimento(`${ed ? 'Abatimento atualizado' : 'Abatimento registrado'}: ${x.qtd} × ${x.nome} (${moeda(r2(x.qtd * loja.precoAbatimento(x)))}).`, x.data); }
    } else if (tipo === 'abat-valor') {
      const x = tentar(() => loja.salvarAbatValor(d, estado.abat.edit && estado.abat.edit.tipo === 'valor' ? estado.abat.edit.id : null), $('#msg-abat-valor'));
      if (x) { const ed = !!estado.abat.edit; estado.abat.edit = null; estado.abat.rascunho = null; render(); avisoAbatimento(`${ed ? 'Abatimento atualizado' : 'Abatimento registrado'}: ${moeda(x.valor)} (${CF.MOTIVOS_VALOR[x.motivo]}).`, x.data); }
    } else if (tipo === 'diaria') {
      const x = tentar(() => loja.salvarDiaria(d, estado.editandoDiaria), $('#msg-diaria'));
      if (x) { estado.editandoDiaria = null; render(); aviso('Diária salva.'); }
    } else if (tipo === 'pessoal') {
      const x = tentar(() => loja.salvarLancamento(d, estado.editandoLanc), $('#msg-pessoal'));
      if (x) { estado.editandoLanc = null; render(); aviso('Lançamento salvo.'); }
    }
  });

  conteudo.addEventListener('change', (e) => {
    const t = e.target;
    const per = t.closest('.periodo');
    if (per && t.dataset.diaFds) return marcarDiaFds(per.dataset.chave, t.dataset.diaFds, t.checked);
    if (per && t.dataset.campo) return mudarPeriodo(per.dataset.chave, t.dataset.campo, t.value);
    if (t.id === 'venda-data') {
      if (D.valida(t.value)) { estado.vendaForm.data = t.value; estado.vendaSuja = true; const s = t.closest('.form-linha').querySelector('span'); if (s) s.textContent = D.diaSemana(t.value); }
      return;
    }
    if (t.dataset.campoRel === 'agrup') { estado.agrup = t.value; return render(); }
    if (t.dataset.filtroProd) {
      const todos = loja.produtos().map((p) => p.id);
      if (t.dataset.filtroProd === '__todos') estado.filtroProdutos = t.checked ? null : [];
      else {
        const atual = new Set(estado.filtroProdutos || todos);
        t.checked ? atual.add(t.dataset.filtroProd) : atual.delete(t.dataset.filtroProd);
        estado.filtroProdutos = atual.size === todos.length ? null : [...atual];
      }
      return render();
    }
    if (t.id === 'incluir-diarias') { estado.incluirDiarias = t.checked; return atualizarPreviaPDF(); }
    if (t.id === 'arquivo-backup' && t.files[0]) {
      const arq = t.files[0];
      if (!confirm('Restaurar este backup vai SUBSTITUIR todos os dados atuais. Continuar?')) { t.value = ''; return; }
      arq.text().then((txt) => { if (tentar(() => (loja.importar(txt), true))) { aplicarTema(loja.config('tema')); render(); aviso('Backup restaurado.'); } });
    }
    if (t.closest('#form-venda')) { atualizarPrevia(); estado.vendaSuja = true; }
  });
  conteudo.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'abat-texto') { e.preventDefault(); const b = $('[data-acao="abat-interpretar"]'); if (b) b.click(); } });
  conteudo.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'observacao') { estado.observacao = t.value; return atualizarPreviaPDF(); }
    if (t.id === 'abat-texto') { estado.abat.texto = t.value; return; }
    if (t.id === 'venda-cliente') { estado.vendaForm.cliente = t.value; estado.vendaSuja = true; return; }
    if (t.id === 'venda-obs') { estado.vendaForm.obs = t.value; estado.vendaSuja = true; return; }
    if (t.closest('#form-venda') && t.id !== 'venda-data') { atualizarPrevia(); estado.vendaSuja = true; }
  });

  // Dica (tooltip) e mira do gráfico
  const dica = $('#dica');
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest('[data-dica]');
    if (!el) { dica.style.display = 'none'; $$('.g-mira').forEach((m) => m.setAttribute('visibility', 'hidden')); return; }
    dica.textContent = el.dataset.dica; dica.style.display = 'block';
    if (el.dataset.mira) { const m = el.closest('svg').querySelector('.g-mira'); m.setAttribute('x1', el.dataset.mira); m.setAttribute('x2', el.dataset.mira); m.setAttribute('visibility', 'visible'); }
  });
  document.addEventListener('mousemove', (e) => {
    if (dica.style.display !== 'block') return;
    const w = dica.offsetWidth, x = e.clientX + 14 + w > innerWidth ? e.clientX - w - 14 : e.clientX + 14;
    dica.style.left = x + 'px'; dica.style.top = e.clientY + 14 + 'px';
  });
  window.addEventListener('beforeunload', (e) => { if (estado.aba === 'vendas' && estado.vendaSuja) { e.preventDefault(); e.returnValue = ''; } });

  render();
})();
