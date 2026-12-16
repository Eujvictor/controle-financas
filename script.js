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
  const VERSAO = 2;
  const N_CORES = 6; // cores de produto validadas; acima disso, cinza (o nome sempre aparece junto)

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
    nomeMes: (ym) => { const [y, m] = ym.split('-').map(Number); return MESES[m - 1] + ' de ' + y; },
  };

  /* ---------- estrutura e migração ---------- */
  function novaBase() {
    return { versao: VERSAO, criadoEm: agoraISO(), produtos: [], vendas: [], diarias: [], pessoal: [], config: { tema: 'escuro' } };
  }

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
    });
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

  /** Valida e calcula uma linha do registro. Lança ErroValidacao com mensagem para o usuário. */
  function calcLinha(snap, l) {
    const nome = snap.nome;
    const qtd = opcional(l.qtd);
    if (isNaN(qtd) || qtd < 0 || !Number.isInteger(qtd)) erro(`Quantidade inválida para "${nome}": use um número inteiro igual ou maior que zero.`);
    const bruto = r2(qtd * snap.preco);
    let descTipo = ['valor', 'percentual'].includes(l.descTipo) ? l.descTipo : 'nenhum';
    const descInformado = descTipo === 'nenhum' ? 0 : opcional(l.descValor);
    if (isNaN(descInformado) || descInformado < 0) erro(`Desconto inválido para "${nome}".`);
    let desconto = 0;
    if (descTipo === 'percentual') {
      if (descInformado > 100) erro(`O desconto de "${nome}" não pode passar de 100%.`);
      desconto = r2(bruto * descInformado / 100);
    } else if (descTipo === 'valor') {
      desconto = r2(descInformado);
    }
    if (desconto > bruto) erro(`O desconto de "${nome}" (${moeda(desconto)}) é maior que o faturamento bruto do item (${moeda(bruto)}).`);
    const taxa = opcional(l.taxa);
    if (isNaN(taxa) || taxa < 0) erro(`Taxa inválida para "${nome}".`);
    if (r2(desconto + taxa) > bruto) erro(`Desconto + taxa de "${nome}" (${moeda(desconto + taxa)}) passam do faturamento bruto do item (${moeda(bruto)}).`);
    if (descInformado === 0) descTipo = 'nenhum';
    return { qtd, descTipo, descInformado: r2(descInformado), desconto, taxa: r2(taxa) };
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
    const itensDoProduto = (id) => b.vendas.flatMap((v) => v.itens.filter((i) => i.produtoId === id));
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
      const p = Object.assign({ id: uid() }, v, { ativo: true, criadoEm: agoraISO(), atualizadoEm: agoraISO(), ordem, corIdx: corLivre() });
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
      b.produtos = b.produtos.filter((x) => x.id !== id); salvar();
    }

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

    /** Itens (achatados, com a data) no período, opcionalmente só de alguns produtos. */
    function itensPeriodo(ini, fim, ids) {
      const filtro = ids ? new Set(ids) : null;
      return b.vendas
        .filter((v) => v.data >= ini && v.data <= fim)
        .flatMap((v) => v.itens.filter((i) => !filtro || filtro.has(i.produtoId)).map((i) => Object.assign({ data: v.data }, i)));
    }
    const resumo = (ini, fim, ids) => agregar(itensPeriodo(ini, fim, ids), ordemProduto);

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
    /**
     * HTML do PDF de fechamento. Mostra SOMENTE faturamento bruto (com desconto e taxa
     * informativos). Nunca mostra líquido, custo, lucro, margem, investimentos ou saldo.
     */
    function htmlFechamento(per, incluirDiarias, observacao) {
      const ag = resumo(per.ini, per.fim, null);
      const dias = new Set(itensPeriodo(per.ini, per.fim, null).map((i) => i.data)).size;
      const t = ag.total;
      const ini = per.ini === '0000-01-01' ? (b.vendas[0] ? b.vendas[0].data : D.hoje()) : per.ini;
      const fim = per.fim === '9999-12-31' ? D.hoje() : per.fim;
      let h = `<div class="rel">
<h1>Fechamento de Vendas</h1>
<div class="meta">Período: <b>${esc(per.rotulo)}</b> (${D.br(ini)} a ${D.br(fim)}) · ${dias} dia(s) com vendas · Gerado em ${new Date().toLocaleString('pt-BR')}</div>
<h2>Resultado por produto</h2>`;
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
      const obs = String(observacao || '').trim();
      if (obs) h += `<h2>Observação</h2><div class="observacao sec-observacao">${esc(obs)}</div>`;
      h += `<div class="cartao-total sec-total"><span>TOTAL</span><b>${moeda(t.bruto)}</b><small>Faturamento bruto de todas as sobremesas do período</small></div>`;
      if (incluirDiarias) {
        const ds = diariasPeriodo(per.ini, per.fim);
        const tot = r2(ds.reduce((s, x) => s + x.valor, 0));
        h += `<h2 class="sec-diarias">Diárias (seção separada)</h2>`;
        h += ds.length
          ? `<table><thead><tr><th>Data</th><th>Descrição</th><th class="n">Valor</th></tr></thead><tbody>${ds.map((x) => `<tr><td>${D.br(x.data)}</td><td>${esc(x.descricao)}${x.obs ? ' — ' + esc(x.obs) : ''}</td><td class="n">${moeda(x.valor)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Total de diárias</td><td class="n">${moeda(tot)}</td></tr></tfoot></table>`
          : `<p>Nenhuma diária registrada neste período.</p>`;
        h += `<p class="obs">As diárias não fazem parte do TOTAL das sobremesas.</p>`;
      }
      return h + `</div>`;
    }

    return {
      config, definirConfig,
      produtos, ativos, produto, corProduto, ordemProduto, temVendas, qtdVendida,
      criarProduto, editarProduto, definirAtivo, excluirProduto,
      vendaDoDia, linhasRegistro, salvarDia, excluirDia, itensPeriodo, resumo, resumoAgrupado, evolucao,
      salvarDiaria, excluirDiaria, diariasPeriodo, diaria,
      salvarLancamento, excluirLancamento, lancamento, resumoPessoal, TIPOS_PESSOAL,
      exportar, importar, htmlFechamento,
      vendas: () => b.vendas, diarias: () => b.diarias, pessoal: () => b.pessoal,
      primeiraData: () => (b.vendas[0] ? b.vendas[0].data : null),
      _base: () => b,
    };
  }

  return { criarLoja, calcItem, calcLinha, agregar, destaques, faixaPrecos, migrar, r2, num, moeda, pct, esc, D, MESES, ErroValidacao, CHAVE, N_CORES };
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

  const hoje = D.hoje();
  const periodoPadrao = (modo) => ({ modo, dia: hoje, mes: hoje.slice(0, 7), ini: hoje.slice(0, 8) + '01', fim: hoje });
  const estado = {
    aba: 'dashboard',
    periodos: { dashboard: periodoPadrao('mes'), historico: periodoPadrao('mes'), relatorio: periodoPadrao('mes'), fechamento: periodoPadrao('semana'), diarias: periodoPadrao('mes') },
    filtroProdutos: null, // null = todos
    agrup: 'dia',
    evol: 'semanal',
    vendaData: hoje,
    vendaSuja: false,
    editandoProduto: null,
    editandoDiaria: null,
    editandoLanc: null,
    incluirDiarias: false,
    observacao: '',
  };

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
    if (p.modo === 'semana') { const s = D.semana(p.dia); return { ini: s.ini, fim: s.fim, rotulo: `Semana de ${D.br(s.ini)} a ${D.br(s.fim)}` }; }
    if (p.modo === 'mes') { const m = D.mes(p.mes); return { ini: m.ini, fim: m.fim, rotulo: D.nomeMes(p.mes) }; }
    if (p.modo === 'personalizado') {
      let ini = D.valida(p.ini) ? p.ini : hoje, fim = D.valida(p.fim) ? p.fim : hoje;
      if (ini > fim) [ini, fim] = [fim, ini];
      return { ini, fim, rotulo: `${D.br(ini)} a ${D.br(fim)}` };
    }
    return { ini: '0000-01-01', fim: '9999-12-31', rotulo: 'Todo o período' };
  }
  function periodoHTML(chave) {
    const p = estado.periodos[chave];
    const anoAtual = Number(hoje.slice(0, 4));
    const anoMin = Math.min(anoAtual - 2, Number((loja.primeiraData() || hoje).slice(0, 4)));
    let campos = '';
    if (p.modo === 'semana') campos = `<label>Qualquer dia da semana<input type="date" data-campo="dia" value="${p.dia}"></label>`;
    else if (p.modo === 'mes') {
      const [a, m] = p.mes.split('-').map(Number);
      campos = `<label>Mês<select data-campo="mesM">${CF.MESES.map((n, i) => `<option value="${i + 1}"${i + 1 === m ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Ano<select data-campo="mesA">${Array.from({ length: anoAtual + 2 - anoMin }, (_, i) => anoMin + i).map((y) => `<option${y === a ? ' selected' : ''}>${y}</option>`).join('')}</select></label>`;
    } else if (p.modo === 'personalizado') campos = `<label>Data inicial<input type="date" data-campo="ini" value="${p.ini}"></label><label>Data final<input type="date" data-campo="fim" value="${p.fim}"></label>`;
    const navega = p.modo === 'semana' || p.modo === 'mes';
    return `<div class="periodo" data-chave="${chave}">
      <label>Período<select data-campo="modo">
        ${[['semana', 'Semana'], ['mes', 'Mês'], ['personalizado', 'Período personalizado'], ['tudo', 'Todo o período']].map(([v, n]) => `<option value="${v}"${p.modo === v ? ' selected' : ''}>${n}</option>`).join('')}
      </select></label>${campos}
      ${navega ? `<div class="nav"><button class="btn" data-acao="per-ant" data-chave="${chave}" title="Anterior" aria-label="Período anterior">◀</button><button class="btn" data-acao="per-prox" data-chave="${chave}" title="Próximo" aria-label="Próximo período">▶</button></div>` : ''}
      <span class="rotulo">${esc(resolverPeriodo(p).rotulo)}</span>
    </div>`;
  }
  function mudarPeriodo(chave, campo, valor) {
    const p = estado.periodos[chave];
    if (campo === 'modo') p.modo = valor;
    else if (campo === 'mesM') p.mes = p.mes.slice(0, 4) + '-' + String(valor).padStart(2, '0');
    else if (campo === 'mesA') p.mes = valor + p.mes.slice(4);
    else if (D.valida(valor)) p[campo] = valor;
    render();
  }
  function navegarPeriodo(chave, dir) {
    const p = estado.periodos[chave];
    if (p.modo === 'semana') p.dia = D.add(p.dia, 7 * dir);
    else if (p.modo === 'mes') p.mes = D.addMes(p.mes, dir);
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
  function abaDashboard() {
    const per = resolverPeriodo(estado.periodos.dashboard);
    const ag = loja.resumo(per.ini, per.fim, null);
    const t = ag.total;
    const ds = CF.destaques(ag.porProduto, t);
    let h = '';
    if (!loja.produtos().length) h += `<div class="cartao"><h2>Comece por aqui</h2><p class="nota">Cadastre suas sobremesas (nome, preço e custo). Depois, registre as vendas de cada dia.</p><div class="acoes"><button class="btn primario" data-aba-ir="produtos">Cadastrar sobremesas</button></div></div>`;
    h += `<div class="filtros">${periodoHTML('dashboard')}</div>`;
    const k = (r, v, cl) => `<div class="kpi ${cl || ''}"><div class="r">${r}</div><div class="v">${v}</div></div>`;
    h += `<div class="kpis" id="kpis">
      ${k('Faturamento bruto', moeda(t.bruto))}
      ${k('Descontos', moeda(t.desc))}
      ${k('Taxas', moeda(t.taxa))}
      ${k('Faturamento líquido', moeda(t.liq), 'destaque')}
      ${k('Custo total', moeda(t.custo))}
      ${k('Lucro líquido', `<span class="${sinal(t.lucro)}">${moeda(t.lucro)}</span>`, 'destaque')}
      ${k('Quantidade vendida', t.qtd + ' un.')}
    </div>`;
    const dq = (r, p, v) => `<div class="kpi"><div class="r">${r}</div><div class="v">${p ? ponto(p.produtoId) + esc(p.nome) : '—'}</div><small>${p ? v(p) : 'Sem vendas no período'}</small></div>`;
    h += `<div class="destaques">
      ${dq('Produto que mais vendeu', ds.maisVendido, (p) => p.qtd + ' unidades')}
      ${dq('Produto que mais faturou', ds.maisFaturou, (p) => moeda(p.bruto) + ' de faturamento bruto')}
      ${dq('Maior lucro líquido', ds.maiorLucro, (p) => moeda(p.lucro) + ' de lucro líquido')}
    </div>`;
    h += `<div class="grade-2">
      <div class="cartao"><div class="cartao-cab"><h2>Participação no faturamento bruto</h2></div>
        ${ds.participacao.length ? ds.participacao.map((p) => `<div class="part-linha" data-dica="${esc(p.nome)}\n${pct(p.pct)} do faturamento bruto\n${moeda(p.bruto)}">
          <div class="part-nome">${ponto(p.produtoId)}<span>${esc(p.nome)}</span></div>
          <div class="part-trilho"><div class="part-barra" style="--c:${loja.corProduto(p.produtoId)};width:${Math.max(0, p.pct).toFixed(2)}%"></div></div>
          <div class="part-val"><b>${pct(p.pct)}</b> ${moeda(p.bruto)}</div></div>`).join('') : `<div class="vazio">Sem vendas no período.</div>`}
      </div>
      <div class="cartao"><div class="cartao-cab"><h2>Evolução ${estado.evol === 'mensal' ? 'mensal' : 'semanal'}</h2>
        <div class="alterna" role="group" aria-label="Agrupamento"><button data-acao="evol" data-v="semanal" aria-pressed="${estado.evol === 'semanal'}">Semanal</button><button data-acao="evol" data-v="mensal" aria-pressed="${estado.evol === 'mensal'}">Mensal</button></div></div>
        <div class="legenda"><span><i></i>Faturamento líquido</span><span><i class="tracejada"></i>Lucro líquido</span></div>
        <div class="grafico" id="grafico"></div>
        <p class="nota">${estado.evol === 'mensal' ? 'Últimos 6 meses' : 'Últimas 8 semanas'} até ${D.br(per.fim > hoje ? hoje : per.fim)}, todos os produtos.</p>
      </div>
    </div>`;
    h += `<div class="cartao"><div class="cartao-cab"><h2>Resultado por produto — ${esc(per.rotulo)}</h2></div>${tabelaResumo(ag)}
      <p class="nota">Diárias e finanças pessoais não entram nestes números.</p></div>`;
    return h;
  }
  function desenharGrafico() {
    const el = $('#grafico'); if (!el) return;
    const per = resolverPeriodo(estado.periodos.dashboard);
    const fim = per.fim > hoje ? hoje : per.fim; // não desenha semanas/meses que ainda não chegaram
    const pts = loja.evolucao(estado.evol, fim, estado.evol === 'mensal' ? 6 : 8);
    const W = 600, H = 250, m = { t: 14, r: 86, b: 30, l: 74 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const vals = pts.flatMap((p) => [p.liq, p.lucro]);
    let max = Math.max(0, ...vals), min = Math.min(0, ...vals);
    if (max === min) max = min + 100;
    const passoBruto = (max - min) / 4, mag = Math.pow(10, Math.floor(Math.log10(passoBruto)));
    const passo = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= passoBruto);
    min = Math.floor(min / passo) * passo; max = Math.ceil(max / passo) * passo;
    const x = (i) => m.l + (pts.length === 1 ? iw / 2 : (i * iw) / (pts.length - 1));
    const y = (v) => m.t + ((max - v) / (max - min)) * ih;
    const compacto = (v) => (Math.abs(v) >= 1000 ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : 'R$ ' + v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }));
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução do faturamento líquido e do lucro líquido">`;
    for (let v = min; v <= max + 1e-9; v += passo) s += `<line class="${Math.abs(v) < 1e-9 ? 'g-zero' : 'g-grade'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="g-txt" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${compacto(v)}</text>`;
    pts.forEach((p, i) => (s += `<text class="g-txt" x="${x(i)}" y="${H - 8}" text-anchor="middle">${p.rotulo}</text>`));
    s += `<line class="g-mira" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}" visibility="hidden"/>`;
    const linha = (k, cl) => `<path class="${cl}" d="${pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[k]).toFixed(1)).join(' ')}"/>` + pts.map((p, i) => `<circle class="g-ponto-${cl.slice(2)}" cx="${x(i)}" cy="${y(p[k])}" r="4"/>`).join('');
    s += linha('liq', 'g-liq') + linha('lucro', 'g-lucro');
    const ul = pts[pts.length - 1];
    let yl = y(ul.liq), yu = y(ul.lucro);
    if (Math.abs(yl - yu) < 14) { const mid = (yl + yu) / 2; if (ul.liq >= ul.lucro) { yl = mid - 7; yu = mid + 7; } else { yl = mid + 7; yu = mid - 7; } }
    s += `<text class="g-rot" x="${x(pts.length - 1) + 10}" y="${yl + 4}" font-weight="600">Líquido</text><text class="g-rot" x="${x(pts.length - 1) + 10}" y="${yu + 4}">Lucro</text>`;
    const banda = pts.length === 1 ? iw : iw / (pts.length - 1);
    pts.forEach((p, i) => {
      const dica = `${estado.evol === 'mensal' ? p.rotulo : 'Semana de ' + D.br(p.ini) + ' a ' + D.br(p.fim)}\nFat. bruto: ${moeda(p.bruto)}\nFat. líquido: ${moeda(p.liq)}\nLucro líquido: ${moeda(p.lucro)}\nQuantidade: ${p.qtd}`;
      s += `<rect class="g-alvo" x="${x(i) - banda / 2}" y="${m.t}" width="${banda}" height="${ih}" data-dica="${esc(dica)}" data-mira="${x(i)}"/>`;
    });
    el.innerHTML = s + '</svg>';
  }

  /* ================= MÓDULO: REGISTRO DE VENDAS ================= */
  function abaVendas() {
    const data = estado.vendaData;
    const venda = loja.vendaDoDia(data);
    const linhas = loja.linhasRegistro(data);
    let h = `<div class="cartao" id="form-venda"><div class="cartao-cab"><h2>Registrar vendas do dia</h2>
      ${venda ? `<span class="tag edit">Dia já registrado: você está editando</span>` : ''}</div>
      <div class="form-linha" style="margin-bottom:12px"><label class="estreito" style="flex:0 1 180px">Data da venda<input type="date" id="venda-data" value="${data}"></label><span style="align-self:center;color:var(--texto-2)">${D.diaSemana(data)}</span></div>`;
    if (!linhas.length) {
      h += `<div class="vazio">Nenhuma sobremesa ativa. Cadastre ou ative produtos em <a href="#" data-aba-ir="produtos">Produtos e Sobremesas</a>.</div></div>`;
    } else {
      h += `<div class="itens-venda">${linhas.map((l) => {
        const mudou = l.gravado && l.cadastroAtual && (l.cadastroAtual.preco !== l.preco || l.cadastroAtual.custo !== l.custo || l.cadastroAtual.nome !== l.nome);
        return `<div class="item-venda" data-produto="${l.produtoId}" data-preco="${l.preco}" data-custo="${l.custo}" data-nome="${esc(l.nome)}">
        <div class="prod">${ponto(l.produtoId)}<b>${esc(l.nome)}</b> ${!l.ativo ? '<span class="tag">desativado</span>' : ''}
          <small style="display:block">Venda ${moeda(l.preco)} · custo ${moeda(l.custo)}${mudou ? ' (valores da época desta venda)' : ''}</small></div>
        <label>Quantidade<input class="in-qtd" type="number" min="0" step="1" inputmode="numeric" value="${l.qtd || ''}" placeholder="0"></label>
        <label>Desconto (opcional)<span class="grupo-desc"><select class="in-desc-tipo" aria-label="Tipo de desconto"><option value="nenhum"${l.descTipo === 'nenhum' ? ' selected' : ''}>Sem</option><option value="valor"${l.descTipo === 'valor' ? ' selected' : ''}>R$</option><option value="percentual"${l.descTipo === 'percentual' ? ' selected' : ''}>%</option></select><input class="in-desc-valor" type="text" inputmode="decimal" value="${valorInput(l.descInformado)}" placeholder="0,00" ${l.descTipo === 'nenhum' ? 'disabled' : ''}></span></label>
        <label>Taxa R$ (opcional)<input class="in-taxa" type="text" inputmode="decimal" value="${valorInput(l.taxa)}" placeholder="0,00"></label>
        <div class="res"><span>Bruto<b class="c-bruto">—</b></span><span>Desconto<b class="c-desc">—</b></span><span>Líquido<b class="c-liq">—</b></span><span>Lucro<b class="c-lucro">—</b></span></div>
        <div class="erro-linha"></div></div>`;
      }).join('')}</div>
      <div class="total-dia" id="total-dia"></div>
      <div class="acoes"><button class="btn primario" data-acao="salvar-dia">Salvar vendas do dia</button>
        ${venda ? `<button class="btn perigo" data-acao="excluir-dia" data-data="${data}">Excluir registro deste dia</button>` : ''}
        <small>Para tirar um produto do dia, deixe a quantidade vazia ou 0.</small></div>
      <p class="msg" id="msg-venda"></p></div>`;
    }
    // Histórico agrupado por semana
    const per = resolverPeriodo(estado.periodos.historico);
    const semanas = loja.resumoAgrupado(per.ini, per.fim, null, 'semana').reverse();
    h += `<div class="cartao"><div class="cartao-cab"><h2>Histórico de vendas</h2></div><div class="filtros" style="padding:0;border:0;box-shadow:none;background:transparent">${periodoHTML('historico')}</div>`;
    if (!semanas.length) h += `<div class="vazio">Nenhuma venda neste período.</div>`;
    semanas.forEach((s) => {
      const dias = loja.resumoAgrupado(s.ini, s.fim, null, 'dia').filter((d) => d.chave >= per.ini && d.chave <= per.fim).reverse();
      h += `<div class="semana-bloco"><div class="cab"><h3>${esc(s.rotulo)}</h3><small>Total da semana: ${s.total.qtd} un. · bruto ${moeda(s.total.bruto)} · líquido ${moeda(s.total.liq)} · lucro ${moeda(s.total.lucro)}</small></div><div class="corpo">
        <h3 style="font-size:.85rem;color:var(--texto-2);margin-bottom:4px">Total da semana por produto</h3>${tabelaResumo(agSemanaNoPeriodo(s, per), '', 'Total da semana')}
        ${dias.map((d) => `<div class="dia-bloco"><div class="cab-dia"><h3>${esc(d.rotulo)}</h3><span class="acoes" style="margin:0"><button class="btn peq" data-acao="editar-dia" data-data="${d.chave}">Editar</button><button class="btn peq perigo" data-acao="excluir-dia" data-data="${d.chave}">Excluir</button></span></div>${tabelaDia(d)}</div>`).join('')}
      </div></div>`;
    });
    return h + `</div>`;
  }
  function agSemanaNoPeriodo(s, per) {
    const ini = s.ini < per.ini ? per.ini : s.ini, fim = s.fim > per.fim ? per.fim : s.fim;
    return loja.resumo(ini, fim, null);
  }
  function tabelaDia(d) {
    const linhas = d.itens.map((i) => { const c = CF.calcItem(i); return `<tr><td class="nome">${ponto(i.produtoId)}${esc(i.nome)}</td><td class="n">${i.qtd}</td><td class="n">${moeda(i.preco)}</td><td class="n">${moeda(c.bruto)}</td><td class="n">${moeda(c.desc)}${i.descTipo === 'percentual' ? ` <small>(${String(i.descInformado).replace('.', ',')}%)</small>` : ''}</td><td class="n">${moeda(c.taxa)}</td><td class="n">${moeda(c.liq)}</td><td class="n">${moeda(c.custo)}</td><td class="n${sinal(c.lucro)}">${moeda(c.lucro)}</td></tr>`; }).join('');
    const t = d.total;
    return `<div class="tabela-wrap"><table class="tab"><thead><tr><th>Produto</th><th class="n">Qtd</th><th class="n">Preço unit.</th><th class="n">Fat. bruto</th><th class="n">Desconto</th><th class="n">Taxa</th><th class="n">Fat. líquido</th><th class="n">Custo</th><th class="n">Lucro líquido</th></tr></thead><tbody>${linhas}</tbody>
      <tfoot><tr><td>Total do dia</td><td class="n">${t.qtd}</td><td class="n">—</td><td class="n">${moeda(t.bruto)}</td><td class="n">${moeda(t.desc)}</td><td class="n">${moeda(t.taxa)}</td><td class="n">${moeda(t.liq)}</td><td class="n">${moeda(t.custo)}</td><td class="n${sinal(t.lucro)}">${moeda(t.lucro)}</td></tr></tfoot></table></div>`;
  }
  function lerLinhasVenda() {
    return $$('.item-venda').map((el) => ({
      produtoId: el.dataset.produto,
      qtd: $('.in-qtd', el).value,
      descTipo: $('.in-desc-tipo', el).value,
      descValor: $('.in-desc-valor', el).value,
      taxa: $('.in-taxa', el).value,
    }));
  }
  function atualizarPrevia() {
    const tot = { qtd: 0, bruto: 0, desc: 0, taxa: 0, liq: 0, custo: 0, lucro: 0 };
    let algumErro = false;
    $$('.item-venda').forEach((el) => {
      const snap = { nome: el.dataset.nome, preco: Number(el.dataset.preco), custo: Number(el.dataset.custo) };
      const l = { qtd: $('.in-qtd', el).value, descTipo: $('.in-desc-tipo', el).value, descValor: $('.in-desc-valor', el).value, taxa: $('.in-taxa', el).value };
      $('.in-desc-valor', el).disabled = l.descTipo === 'nenhum';
      const erroEl = $('.erro-linha', el);
      try {
        const c = CF.calcLinha(snap, l);
        const r = CF.calcItem(Object.assign({}, snap, c));
        $('.c-bruto', el).textContent = moeda(r.bruto); $('.c-desc', el).textContent = moeda(r.desc);
        $('.c-liq', el).textContent = moeda(r.liq); $('.c-lucro', el).textContent = moeda(r.lucro);
        el.classList.toggle('tem-qtd', r.qtd > 0);
        erroEl.classList.remove('vis'); erroEl.textContent = '';
        Object.keys(tot).forEach((k) => (tot[k] = r2(tot[k] + r[k])));
      } catch (e) {
        algumErro = true; erroEl.textContent = e.message; erroEl.classList.add('vis');
        ['.c-bruto', '.c-desc', '.c-liq', '.c-lucro'].forEach((s) => ($(s, el).textContent = '—'));
      }
    });
    const td = $('#total-dia');
    if (td) td.innerHTML = [['Total do dia: quantidade', tot.qtd + ' un.'], ['Fat. bruto', moeda(tot.bruto)], ['Descontos', moeda(tot.desc)], ['Taxas', moeda(tot.taxa)], ['Fat. líquido', moeda(tot.liq)], ['Custo total', moeda(tot.custo)], ['Lucro líquido', moeda(tot.lucro)]].map(([r, v]) => `<span>${r}<b>${v}</b></span>`).join('');
    return !algumErro;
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
    else h += `<div class="tabela-wrap"><table class="tab"><thead><tr><th>Produto</th><th class="n">Preço de venda</th><th class="n">Custo</th><th class="n">Lucro por unidade</th><th>Situação</th><th class="n">Unid. vendidas</th><th>Ações</th></tr></thead><tbody>
      ${lista.map((p) => estado.editandoProduto === p.id ? `<tr data-produto="${p.id}"><td colspan="7"><form data-form="produto-editar" data-id="${p.id}" class="form-linha" autocomplete="off">
          <label>Nome<input type="text" name="nome" maxlength="60" value="${esc(p.nome)}"></label>
          <label class="estreito">Preço de venda (R$)<input type="text" name="preco" inputmode="decimal" value="${valorInput(p.preco)}"></label>
          <label class="estreito">Custo (R$)<input type="text" name="custo" inputmode="decimal" value="${valorInput(p.custo)}"></label>
          <button class="btn primario" type="submit">Salvar</button><button class="btn" type="button" data-acao="cancelar-produto">Cancelar</button></form>
          <p class="nota">Os novos valores valem só para vendas registradas daqui para frente. Vendas já registradas mantêm nome, preço e custo da época.</p></td></tr>`
        : `<tr data-produto="${p.id}"><td class="nome">${ponto(p.id)}<b>${esc(p.nome)}</b></td><td class="n">${moeda(p.preco)}</td><td class="n">${moeda(p.custo)}</td><td class="n${sinal(p.preco - p.custo)}">${moeda(p.preco - p.custo)}</td>
          <td><span class="tag ${p.ativo ? 'ativo' : ''}">${p.ativo ? 'Ativo' : 'Desativado'}</span></td><td class="n">${loja.qtdVendida(p.id)}</td>
          <td><span class="acoes" style="margin:0;flex-wrap:nowrap"><button class="btn peq" data-acao="editar-produto" data-id="${p.id}">Editar</button><button class="btn peq" data-acao="alternar-produto" data-id="${p.id}">${p.ativo ? 'Desativar' : 'Ativar'}</button><button class="btn peq perigo" data-acao="excluir-produto" data-id="${p.id}">Excluir</button></span></td></tr>`).join('')}
      </tbody></table></div>
      <p class="nota">Produto desativado não aparece no registro de novas vendas, mas continua no histórico, nos relatórios e nos PDFs. Só é possível excluir um produto que nunca foi vendido.</p>`;
    return h + `</div>`;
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
    return `<div class="filtros">${periodoHTML('fechamento')}</div>
      <div class="cartao"><div class="cartao-cab"><h2>Fechamento de vendas</h2></div>
        <label style="margin-bottom:12px">Observação (opcional)<textarea id="observacao" maxlength="1000" placeholder="Ex.: vendas da feira do bairro, sábado e domingo.">${esc(estado.observacao)}</textarea></label>
        <div class="acoes" style="margin-top:0;gap:18px">
          <label class="interruptor"><input type="checkbox" id="incluir-diarias" ${estado.incluirDiarias ? 'checked' : ''}><span class="trilho"></span>Incluir diárias no PDF</label>
          <button class="btn primario" data-acao="gerar-pdf">Gerar PDF</button>
        </div>
        <p class="nota">O PDF mostra só o faturamento bruto (com desconto e taxa). A observação aparece no PDF apenas se estiver preenchida. Na janela que abrir, escolha "Salvar como PDF". O botão de diárias volta a ficar desligado depois de cada PDF gerado.</p></div>
      <div class="folha-wrap"><div class="folha" id="previa">${loja.htmlFechamento(per, estado.incluirDiarias, estado.observacao)}</div></div>`;
  }
  function atualizarPreviaPDF() {
    const el = $('#previa'); if (!el) return;
    el.innerHTML = loja.htmlFechamento(resolverPeriodo(estado.periodos.fechamento), estado.incluirDiarias, estado.observacao);
  }
  function gerarPDF() {
    const per = resolverPeriodo(estado.periodos.fechamento);
    const area = $('#area-impressao');
    area.innerHTML = loja.htmlFechamento(per, estado.incluirDiarias, estado.observacao);
    const tituloAntigo = document.title;
    document.title = 'Fechamento de vendas - ' + per.rotulo.replace(/\//g, '-');
    try { window.print(); } finally {
      document.title = tituloAntigo;
      estado.incluirDiarias = false; // toda nova geração começa desligada
      render();
    }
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
      <p class="nota">Registros: ${b.produtos.length} produto(s), ${b.vendas.length} dia(s) de venda, ${b.diarias.length} diária(s), ${b.pessoal.length} lançamento(s) pessoal(is) · ${(tam / 1024).toFixed(1)} KB.</p>
      <div class="acoes"><button class="btn primario" data-acao="exportar">Baixar backup (.json)</button>
        <label class="btn" style="flex-direction:row;color:var(--texto);font-weight:550">Restaurar backup…<input type="file" id="arquivo-backup" accept=".json,application/json" hidden></label></div>
      <p class="nota">Restaurar substitui todos os dados atuais pelos do arquivo. Para passar os dados para outro aparelho, baixe o backup em um e restaure no outro.</p></div>`;
  }

  /* ---------- render ---------- */
  const ABAS = { dashboard: abaDashboard, vendas: abaVendas, produtos: abaProdutos, relatorios: abaRelatorios, fechamento: abaFechamento, diarias: abaDiarias, pessoal: abaPessoal, dados: abaDados };
  function render() {
    $$('#menu button[data-aba]').forEach((b) => { if (b.dataset.aba === estado.aba) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    conteudo.innerHTML = `<div class="conteudo-limite">${ABAS[estado.aba]()}</div>`;
    if (estado.aba === 'dashboard') desenharGrafico();
    if (estado.aba === 'vendas') { atualizarPrevia(); estado.vendaSuja = false; }
  }
  function irPara(aba) {
    if (!ABAS[aba]) return;
    if (estado.aba === 'vendas' && estado.vendaSuja && !confirm('Há vendas digitadas e não salvas. Sair mesmo assim?')) return;
    estado.aba = aba;
    if (aba === 'fechamento') estado.incluirDiarias = false;
    estado.editandoProduto = estado.editandoDiaria = estado.editandoLanc = null;
    render(); window.scrollTo(0, 0);
  }
  window.__app = { render, irPara, estado, gerarPDF, alternarMenu };

  /* ---------- eventos do conteúdo ---------- */
  conteudo.addEventListener('click', (e) => {
    const ir = e.target.closest('[data-aba-ir]');
    if (ir) { e.preventDefault(); irPara(ir.dataset.abaIr); return; }
    const b = e.target.closest('[data-acao]'); if (!b) return;
    const a = b.dataset.acao, id = b.dataset.id;
    switch (a) {
      case 'per-ant': return navegarPeriodo(b.dataset.chave, -1);
      case 'per-prox': return navegarPeriodo(b.dataset.chave, 1);
      case 'evol': estado.evol = b.dataset.v; return render();
      case 'salvar-dia': {
        const msg = $('#msg-venda');
        const r = tentar(() => ({ v: loja.salvarDia(estado.vendaData, lerLinhasVenda()) }), msg);
        if (r) { estado.vendaSuja = false; render(); aviso(r.v ? `Vendas de ${D.br(estado.vendaData)} salvas.` : `Registro de ${D.br(estado.vendaData)} removido (nenhuma quantidade).`); }
        return;
      }
      case 'excluir-dia': {
        const data = b.dataset.data;
        if (!confirm(`Excluir todas as vendas de ${D.br(data)}? Isso não pode ser desfeito.`)) return;
        tentar(() => loja.excluirDia(data)); estado.vendaSuja = false; render(); aviso('Registro do dia excluído.'); return;
      }
      case 'editar-dia': {
        if (estado.vendaSuja && !confirm('Há vendas digitadas e não salvas. Descartar?')) return;
        estado.vendaData = b.dataset.data; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return;
      }
      case 'editar-produto': estado.editandoProduto = id; return render();
      case 'cancelar-produto': estado.editandoProduto = null; return render();
      case 'alternar-produto': { const p = loja.produto(id); if (tentar(() => loja.definirAtivo(id, !p.ativo))) { render(); aviso(p.ativo ? `"${p.nome}" ativado.` : `"${p.nome}" desativado. Ele continua no histórico e nos relatórios.`); } return; }
      case 'excluir-produto': {
        const p = loja.produto(id);
        if (loja.temVendas(id)) { tentar(() => loja.excluirProduto(id)); return; }
        if (!confirm(`Excluir "${p.nome}"? Ele nunca foi vendido, então nada do histórico será afetado.`)) return;
        tentar(() => loja.excluirProduto(id)); render(); aviso('Produto excluído.'); return;
      }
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
    if (per && t.dataset.campo) return mudarPeriodo(per.dataset.chave, t.dataset.campo, t.value);
    if (t.id === 'venda-data') {
      if (!D.valida(t.value)) return;
      if (estado.vendaSuja && !confirm('Há vendas digitadas e não salvas. Trocar de data mesmo assim?')) { t.value = estado.vendaData; return; }
      estado.vendaData = t.value; return render();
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
  conteudo.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'observacao') { estado.observacao = t.value; return atualizarPreviaPDF(); }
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
