(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  if(location.hostname!=='deploy-preview-12--tetokamasssorteospro.netlify.app')return;
  const rifaQA='6c832abe-7d3e-4ce2-a43c-c6e662b59282';
  const consulta=new URLSearchParams(location.search);
  const enlace=consulta.get('venta_qa')==='1';
  const privada=enlace && consulta.get('dinamica')==='privada';
  const destino=()=>privada?'eff376c8-4d4e-4581-9faa-1d90df365b14':(enlace?rifaQA:(RIFA_ID===rifaQA?rifaQA:null));
  const entry = byId("abrirVentaAsistida");
  const dialog = byId("ventaAsistida");
  const form = byId("mvaFormulario");
  const notice = byId("mvaAviso");
  const guestBox = byId("mvaInvitado");
  let ayuda=null, memoria=null, memoriaClave=null;
  if(enlace){
    const panel=document.createElement('section');
    panel.className='card';ayuda=document.createElement('p');
    ayuda.textContent='Inicia sesión con la cuenta MASS que Olgas designó para la prueba.';
    panel.append(ayuda,entry);document.body.prepend(panel);
  }
  let userId = null;
  let generation = 0;
  let refreshNumber = 0;
  let context = null;
  let draft = null;
  let attempt = null;
  let buyerPort = null;
  let frame = null;
  let startupTimer = null;
  let apertura = null;
  let busy = false;
  let currentRaffle = null;
  // Only an opaque folio survives reload. The buyer's key belongs to the isolated frame.
  const storageKey = () => "mass.qa.va.folio." + userId + "." + currentRaffle;
  function saved(id) {
    if(id!==undefined){memoria=id;memoriaClave=storageKey();}
    try {
      if (id === undefined) return sessionStorage.getItem(storageKey()) || (memoriaClave===storageKey()?memoria:null);
      if (id === null) sessionStorage.removeItem(storageKey());
      else sessionStorage.setItem(storageKey(), id);
    } catch { /* The current form still works with storage disabled. */ }
    return memoriaClave===storageKey()?memoria:null;
  }
  function stopGuest() {
    clearTimeout(startupTimer);
    apertura?.abort();
    apertura = null;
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
    byId("mvaEmitirQA").disabled=value;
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
    const { data, error } = await supabaseClient.rpc("qa_consultar_pantalla_venta_asistida_segura", {
      p_rifa_id: currentRaffle, p_folio: saved()
    });
    if (error) throw error;
    return data;
  }
  async function findAccess() {
    const request = ++refreshNumber;
    const id = destino();
    if (id !== currentRaffle) { close(); context = null; entry.hidden = true; }
    currentRaffle = id;
    if(ayuda&&!userId)ayuda.textContent='Inicia sesión con la cuenta MASS que Olgas designó para la prueba.';
    if (!id || !userId) { entry.hidden = true; return; }
    try {
      const info = await fetchContext();
      if (request !== refreshNumber || id !== destino()) return;
      context = info;
      entry.hidden = !(info?.puede_preparar || info?.folio_actual);
      if(ayuda)ayuda.textContent=entry.hidden?'Esta cuenta no tiene acceso a la venta de prueba. Revisa la designación y la vigencia con Olgas.':'Venta de boleto de prueba · Olgas Power Tools';
      if(ayuda && privada && info && entry.hidden)ayuda.textContent='La venta privada está cerrada. Olgas puede revisar las reglas y la fecha de cierre en su panel.';
      if (entry.hidden && dialog.open) close();
    } catch {
      // A missing migration or transient failure must leave ordinary ticket purchases usable.
      if (request === refreshNumber && !dialog.open) {
        entry.hidden=true;if(ayuda)ayuda.textContent='No se pudo consultar la plaza. Actualiza la página para reintentar.';
      }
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
    const label = { preparada: "Folio preparado", aceptada: "Aceptación registrada", emitida: "Boleto de prueba emitido", vencida: "Folio vencido" };
    byId("mvaEstado").textContent = label[sale.estado] || "Folio";
    const data = byId("mvaDatos");
    data.replaceChildren();
    line(data, "Comprador", sale.nombre_titular);
    line(data, "Números base", sale.numeros_base.join(", "));
    line(data, "Cantidad de boletos", sale.cantidad_boletos);
    line(data, "Total", sale.importe_total + " " + sale.moneda);
    line(data, "Receptor del pago", sale.receptor_previsto === "vendedor" ? "Vendedor" : "Organizador");
    line(data, "Folio", sale.folio);
    byId("mvaEmitirQA").hidden=sale.estado!=="aceptada" || !context?.puede_preparar;
    byId("mvaPasar").hidden = sale.estado !== "preparada" || !context?.puede_preparar;
    byId("mvaNueva").hidden = !context?.puede_preparar;
    notice.textContent = sale.estado === "aceptada" ? "El comprador aceptó el folio. Confirma el cobro simulado para emitir el boleto de prueba." : "";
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
    byId("mvaNumeros").value=context.sugerido || '';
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
    if (busy || currentRaffle !== destino() || !context || !userId) return;
    dialog.showModal();
    loadForm();
  };
  byId('mvaEmitirQA').onclick=async()=>{
    if(busy || !context?.puede_preparar || draft?.estado!=='aceptada' || currentRaffle!==destino())return;
    const version=generation, folio=draft.folio;
    setBusy(true);
    try {
      const {data,error}=await supabaseClient.rpc('qa_emitir_boleto_vendedor',{p_organizador_id:context.organizador_id,
        p_folio:folio,p_moneda:draft.moneda,p_importe:draft.importe_total});
      if(version!==generation)return;
      if(error)throw error;
      if(data!==folio)throw Error('Comprueba el estado del folio antes de continuar.');
      await loadForm();
    }catch(e){if(version===generation)showError(e);}
    finally{if(version===generation)setBusy(false);}
  };
  byId("mvaCerrar").onclick = close;
  byId("mvaReintentar").onclick = loadForm;
  byId("mvaNueva").onclick = () => { if (!busy) { saved(null); newForm(); } };
  dialog.addEventListener("cancel", e => { e.preventDefault(); close(); });
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || !context?.puede_preparar || currentRaffle !== destino()) return;
    const name = byId("mvaNombre").value.trim();
    const numbers = byId("mvaNumeros").value.trim().split(/[,\s]+/u);
    if (!name || numbers.length!==1 || !numbers.every(n => /^\d{1,18}$/.test(n))) { notice.textContent = "Escribe el nombre y números base válidos."; return; }
    const body = {p_organizador_id:context.organizador_id,p_rifa_id:currentRaffle,p_nombre_titular:name,
      p_numeros_base:numbers,p_moneda_codigo:byId("mvaMoneda").value,p_receptor_previsto:byId("mvaReceptor").value};
    const input = JSON.stringify(body);
    if (attempt?.input !== input) attempt = {input, id: crypto.randomUUID()};
    saved(attempt.id);
    const version = generation;
    setBusy(true);
    notice.textContent = "Preparando folio…";
    try {
      const {data, error} = await supabaseClient.rpc("qa_preparar_venta_asistida_segura", {...body, p_solicitud_id:attempt.id});
      if (version !== generation) return;
      if (error) throw error;
      summary(data);
    } catch (error) { if (version === generation) showError(error); }
    finally { if (version === generation) setBusy(false); }
  };
  // Armar solo el formulario del comprador. El visor de despliegues puede añadir otros recursos al HTML servido.
  async function cargarPantallaComprador(signal) {
    const archivos = ["/qa-venta-comprador.html", "/qa-venta-comprador.js", "/qa-venta.css"];
    const [html, js, css] = await Promise.all(archivos.map(async ruta => {
      const res = await fetch(ruta, {signal, cache:"no-cache", credentials:"same-origin"});
      if (!res.ok || new URL(res.url).origin !== location.origin) throw Error("No se pudo cargar el formulario del comprador.");
      return res.text();
    }));
    const plantilla = document.createElement("template");
    plantilla.innerHTML = html;
    const cuerpo = plantilla.content.querySelector("main.mva-body");
    if (!cuerpo?.querySelector("#aceptacion") || !cuerpo.querySelector("#aceptar")) {
      throw Error("No se recibió el formulario del comprador.");
    }
    const doc = document.implementation.createHTMLDocument("Revisión del comprador · MASS");
    doc.documentElement.lang = "es";
    const nonce = crypto.randomUUID();
    const politica = doc.createElement("meta");
    politica.httpEquiv = "Content-Security-Policy";
    politica.content = "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'nonce-" + nonce +
      "'; connect-src https://yrmuxelajgmmonbbvshj.supabase.co; base-uri 'none'; form-action 'none'";
    doc.head.prepend(politica);
    const estilo = doc.createElement("style");
    estilo.setAttribute("nonce",nonce);
    estilo.textContent = css;
    doc.head.append(estilo);
    const script = doc.createElement("script");
    script.setAttribute("nonce",nonce);
    script.textContent = js;
    doc.body.className = "mva-guest";
    doc.body.append(cuerpo.cloneNode(true),script);
    return "<!doctype html>" + doc.documentElement.outerHTML;
  }

  byId("mvaPasar").onclick = async () => {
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
    apertura = new AbortController();
    const {signal} = apertura;
    guestBox.textContent = "Abriendo el folio del comprador…";
    const active = () => generation === version && frame === child;
    window.addEventListener("message", event => {
      if (!active() || buyerPort || event.source !== child.contentWindow ||
          event.origin !== "null" || event.data?.accion !== "comprador_preparado") return;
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
            const {error} = await supabaseClient.rpc("qa_vincular_comprador_venta_asistida_segura", {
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
    }, {signal});
    startupTimer = setTimeout(() => {
      if (!active()) return;
      stopGuest();
      showError(new Error("El folio sigue preparado. Pulsa «Pasar al comprador» para reintentar."));
    }, 25000);
    try {
      const pagina = await cargarPantallaComprador(signal);
      if (!active()) return;
      child.srcdoc = pagina;
      guestBox.replaceChildren(child);
    } catch (error) {
      if (!active()) return;
      stopGuest();
      showError(new Error("No se pudo abrir el formulario. El mismo folio sigue preparado. Pulsa «Pasar al comprador»."));
    }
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
