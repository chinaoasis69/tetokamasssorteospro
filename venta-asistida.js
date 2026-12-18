(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const entry = byId("abrirVentaAsistida");
  const dialog = byId("ventaAsistida");
  const form = byId("mvaFormulario");
  const notice = byId("mvaAviso");
  const guestBox = byId("mvaInvitado");
  let userId = null;
  let generation = 0;
  let refreshNumber = 0;
  let context = null;
  let draft = null;
  let attempt = null;
  let buyerPort = null;
  let frame = null;
  let startupTimer = null;
  let busy = false;
  let currentRaffle = null;
  // Only an opaque folio survives reload. The buyer's key belongs to the isolated frame.
  const storageKey = () => "mass.va.folio." + userId + "." + currentRaffle;
  function saved(id) {
    try {
      if (id === undefined) return sessionStorage.getItem(storageKey());
      if (id === null) sessionStorage.removeItem(storageKey());
      else sessionStorage.setItem(storageKey(), id);
    } catch { /* The current form still works with storage disabled. */ }
    return null;
  }
  function stopGuest() {
    clearTimeout(startupTimer);
    buyerPort?.close();
    buyerPort = null;
    frame = null;
    guestBox.replaceChildren();
    guestBox.hidden = true;
    byId("mvaVendedor").hidden = false;
    dialog.setAttribute("aria-labelledby", "mvaTitulo");
    dialog.removeAttribute("aria-label");
  }
  function setBusy(value) {
    busy = value;
    for (const control of form.elements) control.disabled = value;
    byId("mvaPasar").disabled = value;
    byId("mvaNueva").disabled = value;
  }
  function close() {
    generation++;
    stopGuest();
    setBusy(false);
    if (dialog.open) dialog.close();
    form.reset();
    notice.textContent = "";
    byId("mvaDatos").replaceChildren();
    byId("mvaResumen").hidden = true;
    byId("mvaReintentar").hidden = true;
    form.hidden = true;
    draft = attempt = null;
  }
  function showError(error) {
    notice.textContent = error?.message || "No se pudo consultar el folio. Inténtalo otra vez.";
    byId("mvaReintentar").hidden = false;
  }
  async function fetchContext() {
    const { data, error } = await supabaseClient.rpc("consultar_pantalla_venta_asistida_segura", {
      p_rifa_id: currentRaffle, p_folio: saved()
    });
    if (error) throw error;
    return data;
  }
  async function findAccess() {
    const request = ++refreshNumber;
    const id = RIFA_ID || null;
    if (id !== currentRaffle) { close(); context = null; entry.hidden = true; }
    currentRaffle = id;
    if (!id || !userId) { entry.hidden = true; return; }
    try {
      const info = await fetchContext();
      if (request !== refreshNumber || id !== RIFA_ID) return;
      context = info;
      entry.hidden = !(info?.puede_preparar || info?.folio_actual);
      if (entry.hidden && dialog.open) close();
    } catch {
      // A missing migration or transient failure must leave ordinary ticket purchases usable.
      if (request === refreshNumber && !dialog.open) entry.hidden = true;
    }
  }
  function line(list, title, value) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = title;
    dd.textContent = value;
    list.append(dt, dd);
  }
  function summary(sale) {
    draft = sale;
    form.hidden = true;
    byId("mvaResumen").hidden = false;
    const label = { preparada: "Folio preparado", aceptada: "Aceptación registrada", emitida: "Venta emitida", vencida: "Folio vencido" };
    byId("mvaEstado").textContent = label[sale.estado] || "Folio";
    const data = byId("mvaDatos");
    data.replaceChildren();
    line(data, "Comprador", sale.nombre_titular);
    line(data, "Números base", sale.numeros_base.join(", "));
    line(data, "Cantidad de boletos", sale.cantidad_boletos);
    line(data, "Total", sale.importe_total + " " + sale.moneda);
    line(data, "Receptor del pago", sale.receptor_previsto === "vendedor" ? "Vendedor" : "Organizador");
    line(data, "Folio", sale.folio);
    byId("mvaPasar").hidden = sale.estado !== "preparada" || !context?.puede_preparar;
    byId("mvaNueva").hidden = !context?.puede_preparar;
    notice.textContent = sale.estado === "aceptada" ? "El comprador aceptó las reglas. El pago sigue pendiente de confirmación." : "";
    byId("mvaReintentar").hidden = true;
    byId("mvaEstado").focus();
  }
  function newForm() {
    form.reset();
    draft = attempt = null;
    byId("mvaResumen").hidden = true;
    byId("mvaDatos").replaceChildren();
    byId("mvaReintentar").hidden = true;
    notice.textContent = "";
    form.hidden = false;
    byId("mvaMoneda").replaceChildren(...context.monedas.map(code => new Option(code, code)));
    const selected = boletosSeleccionados.filter(b => b.rifa_id === currentRaffle);
    byId("mvaNumeros").value = selected.map(b => b.numero).join(", ");
    byId("mvaNombre").focus();
  }
  async function loadForm() {
    const version = ++generation;
    setBusy(true);
    byId("mvaReintentar").hidden = true;
    form.hidden = byId("mvaResumen").hidden = true;
    notice.textContent = "Consultando folio…";
    try {
      const info = await fetchContext();
      if (version !== generation) return;
      context = info;
      if (!info || (!info.puede_preparar && !info.folio_actual)) { close(); entry.hidden = true; return; }
      byId("mvaRifa").textContent = info.rifa;
      setBusy(false);
      if (info.folio_actual) summary(info.folio_actual);
      else newForm();
    } catch (error) { if (version === generation) showError(error); }
    finally { if (version === generation) setBusy(false); }
  }
  entry.onclick = () => {
    if (busy || currentRaffle !== RIFA_ID || !context || !userId) return;
    dialog.showModal();
    loadForm();
  };
  byId("mvaCerrar").onclick = close;
  byId("mvaReintentar").onclick = loadForm;
  byId("mvaNueva").onclick = () => { if (!busy) { saved(null); newForm(); } };
  dialog.addEventListener("cancel", e => { e.preventDefault(); close(); });
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || !context?.puede_preparar || currentRaffle !== RIFA_ID) return;
    const name = byId("mvaNombre").value.trim();
    const numbers = byId("mvaNumeros").value.trim().split(/[,\s]+/u);
    if (!name || !numbers.every(n => /^\d{1,18}$/.test(n))) { notice.textContent = "Escribe el nombre y números base válidos."; return; }
    const body = {p_organizador_id:context.organizador_id,p_rifa_id:currentRaffle,p_nombre_titular:name,
      p_numeros_base:numbers,p_moneda_codigo:byId("mvaMoneda").value,p_receptor_previsto:byId("mvaReceptor").value};
    const input = JSON.stringify(body);
    if (attempt?.input !== input) attempt = {input, id: crypto.randomUUID()};
    saved(attempt.id);
    const version = generation;
    setBusy(true);
    notice.textContent = "Preparando folio…";
    try {
      const {data, error} = await supabaseClient.rpc("preparar_venta_asistida_segura", {...body, p_solicitud_id:attempt.id});
      if (version !== generation) return;
      if (error) throw error;
      summary(data);
    } catch (error) { if (version === generation) showError(error); }
    finally { if (version === generation) setBusy(false); }
  };
  byId("mvaPasar").onclick = () => {
    if (busy || frame || draft?.estado !== "preparada") return;
    const version = generation;
    const folio = draft.folio;
    const org = context.organizador_id;
    byId("mvaVendedor").hidden = true;
    guestBox.hidden = false;
    dialog.removeAttribute("aria-labelledby");
    dialog.setAttribute("aria-label", "Revisión del comprador");
    const child = document.createElement("iframe");
    frame = child;
    child.title = "Revisión del comprador sin cuenta MASS";
    child.setAttribute("sandbox", "allow-scripts");
    child.referrerPolicy = "no-referrer";
    child.src = "/venta-asistida-comprador.html";
    const active = () => generation === version && frame === child;
    child.onload = () => {
      if (!active()) return;
      buyerPort?.close();
      const channel = new MessageChannel();
      buyerPort = channel.port1;
      buyerPort.onmessage = async ({data}) => {
        if (!active()) return;
        clearTimeout(startupTimer);
        if (data?.accion === "devolver") {
          stopGuest();
          await loadForm();
        } else if (data?.accion === "vincular" && /^[a-f0-9]{64}$/.test(data.codigo)) {
          try {
            const {error} = await supabaseClient.rpc("vincular_comprador_venta_asistida_segura", {
              p_organizador_id:org, p_folio:folio, p_codigo_vinculacion:data.codigo
            });
            if (error) throw error;
            if (active()) buyerPort.postMessage({accion:"vinculado"});
          } catch (error) {
            if (active()) buyerPort.postMessage({accion:"error", mensaje:error?.message || "No se pudo vincular el folio."});
          }
        }
      };
      // A sandbox without allow-same-origin has an opaque origin. Transfer only to this frame.
      child.contentWindow.postMessage({accion:"iniciar", folio, url:SUPABASE_URL, anon:SUPABASE_KEY}, "*", [channel.port2]);
    };
    startupTimer = setTimeout(() => {
      if (!active()) return;
      stopGuest();
      showError(new Error("La pantalla del comprador no respondió. Vuelve a abrir el folio."));
    }, 25000);
    guestBox.replaceChildren(child);
  };
  document.addEventListener("mass:cambio-rifa-venta-asistida", findAccess);
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    const id = session?.user?.id || null;
    if (id === userId) return;
    userId = id;
    ++refreshNumber;
    close();
    entry.hidden = true;
    context = null;
    // Salir del callback de Auth antes de hacer otra consulta a Supabase.
    setTimeout(findAccess, 0);
  });
  window.addEventListener("pageshow", findAccess);
  window.addEventListener("pagehide", close);
})();
