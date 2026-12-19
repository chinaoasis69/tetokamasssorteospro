(() => {
  "use strict";
  const get = id => document.getElementById(id);
  const notice = get("aviso"), form = get("aceptacion");
  const origenVendedor = "https://deploy-preview-12--tetokamasssorteospro.netlify.app";
  const project = "https://yrmuxelajgmmonbbvshj.supabase.co";
  let port, folio, publicKey, key, pairing, digest, timer, pending = false;
  const lifetime = new AbortController();
  async function rpc(name, args) {
    const response = await fetch(project + "/rest/v1/rpc/" + name, {
      method:"POST", mode:"cors", credentials:"omit", cache:"no-store", referrerPolicy:"no-referrer",
      signal:lifetime.signal, headers:{"Content-Type":"application/json", apikey:publicKey, Authorization:"Bearer "+publicKey},
      body:JSON.stringify(args)
    });
    const data = await response.json();
    if (!response.ok) throw Error(data?.message || "No se pudo consultar el folio.");
    return data;
  }
  function fail(error) {
    pending = false; form.hidden = true;
    notice.textContent = error?.message || "Inténtalo otra vez.";
    get("reintentar").hidden = false;
  }
  function accepted() {
    clearTimeout(timer);
    key = pairing = digest = null;
    form.reset(); form.hidden = true;
    get("datos").replaceChildren(); get("regla").textContent = "";
    get("titulo").textContent = "Aceptación registrada";
    notice.textContent = "Aceptaste las reglas de tu folio. Devuelve el equipo al vendedor.";
    get("reintentar").hidden = true;
    get("devolver").focus();
  }
  function line(label, value) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = label; dd.textContent = value; get("datos").append(dt,dd);
  }
  async function review() {
    pending = true;
    get("reintentar").hidden = true;
    try {
      const result = await rpc("qa_consultar_folio_comprador_venta_asistida",{p_folio:folio,p_clave_comprador:key});
      if (result.estado === "aceptado") { accepted(); return; }
      const d = result.presentacion;
      if (result.estado !== "por_aceptar" || d?.folio !== folio || !result.huella_presentacion) throw Error("Folio no disponible.");
      digest = result.huella_presentacion;
      form.reset();get("datos").replaceChildren();
      for (const [label,value] of [
        ["Sorteo",d.rifa],["Organizador",d.organizador],["Titular",d.nombre_titular],["Números base",d.numeros_base.join(", ")],
        ["Números del paquete",d.numeros_del_paquete.join(", ")],["Precio por selección",d.precio_por_seleccion+" "+d.moneda],
        ["Total",d.importe_total+" "+d.moneda],["Quién recibirá el pago",d.receptor_del_pago==="vendedor"?"Vendedor":"Organizador"],
        ["Cierre de ventas",new Date(d.cierre_ventas_en).toLocaleString("es")],["Folio",folio]
      ]) line(label,value);
      get("reglaTitulo").textContent = (d.regla.titulo || "Reglas oficiales") + " · Versión " + d.regla.version;
      get("regla").textContent = d.regla.contenido;
      get("declaracion").textContent = d.declaracion;
      get("aceptar").disabled = false; form.hidden = false;
      notice.textContent = "Revisa los datos y las reglas antes de aceptar.";
      get("titulo").focus();
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (pending) return; // El servidor decide el vencimiento de una solicitud en curso.
        form.hidden = true;
        notice.textContent = "La sesión terminó. Devuelve el equipo al vendedor para abrir otra.";
      }, Math.max(0,new Date(result.vence_en).getTime()-Date.now()));
    } catch (error) { fail(error); }
    finally { pending = false; }
  }
  async function pair() {
    pending = true;
    notice.textContent = "Abriendo el folio…";
    get("reintentar").hidden = true;
    try {
      if (!key) {
        const s = await rpc("iniciar_sesion_comprador_venta_asistida",{});
        key = s.clave_comprador; pairing = s.codigo_vinculacion;
      }
      port.postMessage({accion:"vincular",codigo:pairing});
    } catch (error) { fail(error); }
  }
  window.addEventListener("message", function open(event) {
    if (event.source !== parent || parent === window || event.origin !== origenVendedor) return;
    const setup = event.data;
    if (setup?.accion !== "iniciar" || setup.url !== project || !setup.anon || !setup.folio || !event.ports[0]) return;
    window.removeEventListener("message",open);
    folio = setup.folio; publicKey = setup.anon; port = event.ports[0];
    port.onmessage = ({data}) => {
      if (data?.accion==="vinculado") { pairing = null; review(); }
      else if (data?.accion==="error") fail(new Error(data.mensaje));
    };
    get("devolver").hidden = false;
    port.postMessage({accion:"listo"});
    pair();
  });
  if (parent !== window) parent.postMessage({accion:"comprador_preparado"}, origenVendedor);
  get("devolver").onclick = () => {
    lifetime.abort(); clearTimeout(timer); key = pairing = digest = null;
    port?.postMessage({accion:"devolver"}); get("devolver").disabled = true;
  };
  get("reintentar").onclick = () => { if (!pending) { if (!key || pairing) pair(); else review(); } };
  async function aceptar(event) {
    event.preventDefault();
    if (pending || !digest || !form.reportValidity() || !get("confirmo").checked || !get("nombre").value.trim()) return;
    pending = true;
    get("aceptar").disabled = true;get("devolver").disabled = true;
    notice.textContent = "Registrando tu aceptación…";
    try {
      const r = await rpc("qa_aceptar_folio_comprador_venta_asistida",{
        p_folio:folio,p_clave_comprador:key,p_huella_presentacion:digest,
        p_nombre_escrito:get("nombre").value.trim(),p_acepto:true
      });
      if (r.estado!=="aceptado" || r.folio!==folio) throw Error("Vuelve a consultar el folio.");
      accepted();
    } catch (error) { fail(error); }
    finally { pending=false;get("devolver").disabled=false;get("aceptar").disabled=false; }
  }
  form.onsubmit=aceptar;
  get("aceptar").onclick=aceptar;
})();
