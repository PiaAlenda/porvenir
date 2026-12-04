import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { supabase, supabaseEnabled } from "./supabase.mjs"
import { resolveAssetUrl } from "./storage.mjs"
import { PublicError } from "./errors.mjs"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, "data")
const FILE = path.join(DATA_DIR, "site-config.json")

const TABLE = "site_config"

/**
 * Tope por campo de texto libre del panel. La config se guarda en un JSON
 * (o en una columna `jsonb`), así que sin un límite cada tecla que escribe un
 * admin se convierte en payload grande de la API pública.
 */
const TEXT_LIMITS = {
  title: 120,
  description: 400,
  longDescription: 3000,
  duration: 60,
  modality: 40,
  icon: 40,
  inscriptionDate: 60,
  month: 40,
  schedule: 200,
  /** Resolución ministerial que avala la carrera. */
  aval: 200,
  inscriptionFee: 60,
  inscriptionDocs: 300,
  video: 500,
  ejes: 2000,
}

const VALID_CATEGORIES = new Set(["carrera", "curso-presencial", "curso-virtual"])
const MAX_LIST_ITEMS = 40
const MAX_ITEM_LENGTH = 300
const MAX_TEACHERS = 25
const MAX_SYLLABUS_ENTRIES = 10
const MAX_SUBJECTS_PER_ENTRY = 30

/*
 * Las opciones del formulario de inscripción (por ahora los años y divisiones)
 * viven en el mismo almacén que la config de cursos, pero bajo una clave
 * reservada: no son un curso y no tienen que aparecer como tal. `getConfig` las
 * saca del mapa de cursos y `getFormOptions` las devuelve aparte.
 */
export const FORM_OPTIONS_KEY = "__formulario__"
/** Contrato personalizado subido por el admin. Mismo criterio: no es un curso. */
export const CONTRACT_KEY = "__contrato__"
/** Contrato de los cursos: es distinto del de las carreras y se guarda aparte. */
export const COURSE_CONTRACT_KEY = "__contrato_cursos__"
const CONTRACT_KEYS = { carrera: CONTRACT_KEY, curso: COURSE_CONTRACT_KEY }

/** "curso" o "carrera". Cualquier otro valor se toma como "carrera", el contrato de siempre. */
export function parseContractKind(raw) {
  return raw === "curso" ? "curso" : "carrera"
}
export const DEFAULT_ANIOS_DIVISIONES = ["1 año"]
const MAX_FORM_ITEMS = 40
const MAX_FORM_ITEM_LENGTH = 60
const MAX_FORM_CAMPOS = 60
const MAX_FORM_OPTIONS = 80
const MAX_FORM_ID = 40
const MAX_FORM_LABEL = 120
const MAX_FORM_TEXT = 200

const COURSE_DEFAULT_IMAGES = {
  "curso-danza": "/img/cursos/CURSO DE DANZA.webp",
  "curso-estilismo-moda": "/img/cursos/ESTILISMO DE MODA.webp",
  "curso-franquicia-septiembre": "/img/cursos/franquicia septiembre.webp",
  "curso-higiene-seguridad": "/img/cursos/higiene y seguridad 2 SEPTIEMBRE NUEVO.webp",
  "curso-maquillaje-profesional": "/img/cursos/mAQUILLAJE PROFESIONAL AGOSTO.webp",
  "curso-peinado-profesional": "/img/cursos/peinadp profesional AGOSTO.webp",
  "curso-plomero-cloaquista": "/img/cursos/Plomero cloaquista SEPTIEMBRE.webp",
  "curso-secretariado-administrativo": "/img/cursos/secretariado administrativo.webp",
  "curso-soldadura": "/img/cursos/soldadura SEPTIEMBRE -.webp",
  "curso-instalacion-paneles": "/img/cursos/Instalacion paneles 2026- 2 QR AGOSTO ----.webp",
}

const CAREER_IDS = [
  "tec-mecanica-automotor",
  "tec-metalmecanica",
  "tec-torneria-mecanica",
  "tec-dibujo-publicitario",
  "tec-administracion-contable",
  "tec-refrigeracion-aire-acondicionado",
  "tec-industria-madera",
  "tec-gastronomia-profesional",
  "tec-electronica-general-industrial",
  "tec-electronica-domiciliaria",
  "tec-reparacion-pc",
]

export const MIN_CANTIDAD_TITULARES = 0
export const MAX_CANTIDAD_TITULARES = 999
const DEFAULT_CANTIDAD_TITULARES = 0

/**
 * Normaliza el cupo de titulares guardado en la configuracion.
 * Devuelve null cuando el valor no es un entero dentro del rango permitido.
 */
export function parseCantidadTitulares(raw) {
  if (raw === undefined || raw === null) return null
  if (typeof raw === "string" && !raw.trim()) return null
  const n = typeof raw === "number" ? raw : Number(String(raw).trim())
  if (!Number.isInteger(n)) return null
  if (n < MIN_CANTIDAD_TITULARES || n > MAX_CANTIDAD_TITULARES) return null
  return n
}

function buildDefaults() {
  const map = {}
  for (const id of Object.keys(COURSE_DEFAULT_IMAGES)) {
    map[id] = { image: COURSE_DEFAULT_IMAGES[id], available: true }
  }
  for (const id of CAREER_IDS) {
    map[id] = { image: `/icons/${id}.webp`, available: true }
  }
  return map
}

/**
 * Ids que existen aunque no estén guardados. Borrar la fila de uno de estos no
 * alcanza: `mergeWithDefaults` los vuelve a crear, así que la eliminación se
 * guarda como una lápida `{ removed: true }` en lugar de como una ausencia.
 */
const DEFAULT_IDS = new Set([...Object.keys(COURSE_DEFAULT_IMAGES), ...CAREER_IDS])

/** Mapa guardado tal cual, con las lápidas incluidas. Sin Supabase se cachea. */
let cache = null

/** Parte un valor en líneas, descarta vacíos y corta cada una. */
function splitLines(value) {
  return (value || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * Normaliza una lista de textos (salida laboral, perfil del egresado).
 * Acepta newline en texto plano o un JSON array: el panel antes mandaba el
 * campo como string y ahora lo manda como array.
 */
function normalizeList(raw) {
  let items = []
  if (Array.isArray(raw)) {
    items = raw
  } else if (typeof raw === "string" && raw.trim()) {
    const trimmed = raw.trim()
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) items = parsed
      } catch {
        items = splitLines(raw)
      }
    } else {
      items = splitLines(raw)
    }
  }
  return items
    .map((s) => String(s ?? "").trim().slice(0, MAX_ITEM_LENGTH))
    .filter(Boolean)
    .slice(0, MAX_LIST_ITEMS)
}

function normalizeSyllabus(raw) {
  const entries = []
  const push = (year, subjects) => {
    const list = normalizeList(subjects).slice(0, MAX_SUBJECTS_PER_ENTRY)
    if (!list.length) return
    const cleanYear = String(year ?? "").trim().slice(0, 60)
    entries.push({ year: cleanYear || "Nivel Único", subjects: list })
  }

  let source = raw
  if (typeof raw === "string" && raw.trim()) {
    const trimmed = raw.trim()
    if (trimmed.startsWith("[")) {
      try {
        source = JSON.parse(trimmed)
      } catch {
        // No era JSON: se trata como el campo plano de siempre.
        push("", trimmed)
        return entries
      }
    } else {
      push("", trimmed)
      return entries
    }
  }

  if (!Array.isArray(source)) return entries
  for (const entry of source.slice(0, MAX_SYLLABUS_ENTRIES)) {
    if (!entry || typeof entry !== "object") continue
    // `subjects` llega como array desde el panel, pero tolerate un string con
    // un eje por línea antes que descartar la carga completa.
    const { subjects, ...rest } = entry
    if (Array.isArray(subjects) || typeof subjects === "string") push(rest.year, subjects)
  }
  return entries
}

function normalizeTeachers(raw) {
  let source = raw
  if (typeof raw === "string" && raw.trim()) {
    try {
      source = JSON.parse(raw.trim())
    } catch {
      return []
    }
  }
  if (!Array.isArray(source)) return []

  const out = []
  for (const t of source.slice(0, MAX_TEACHERS)) {
    if (!t || typeof t !== "object") continue
    const name = String(t.name ?? "").trim().slice(0, 120)
    if (!name) continue
    const teacher = { name }
    const title = String(t.title ?? "").trim().slice(0, 160)
    if (title) teacher.title = title
    const legajo = String(t.legajo ?? "").trim().slice(0, 80)
    if (legajo) teacher.legajo = legajo
    // La URL de la foto solo se pisa si viene una; si el admin la borró a
    // propósito llega vacía y se respeta como tal.
    const image = String(t.image ?? "").trim().slice(0, 500)
    if (image) teacher.image = image
    if (t.removeImage === true) teacher.removeImage = true
    out.push(teacher)
  }
  return out
}

function normalizeAniosDivisiones(raw) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const out = []
  for (const item of raw.slice(0, MAX_FORM_ITEMS)) {
    const limpio = String(item ?? "").trim().slice(0, MAX_FORM_ITEM_LENGTH)
    if (!limpio || seen.has(limpio)) continue
    seen.add(limpio)
    out.push(limpio)
  }
  return out
}

/** Opciones de un desplegable: pares { value, label }, sin vacíos. */
function normalizeOptions(raw) {
  if (!Array.isArray(raw)) return undefined
  const out = []
  for (const o of raw.slice(0, MAX_FORM_OPTIONS)) {
    if (!o || typeof o !== "object") continue
    const value = String(o.value ?? "").trim().slice(0, 80)
    const label = String(o.label ?? "").trim().slice(0, MAX_FORM_LABEL)
    if (!value || !label) continue
    out.push({ value, label })
  }
  return out
}

/**
 * Normaliza el esquema del formulario que manda el panel. Solo recorta textos
 * y límites: no conoce los campos válidos (eso lo hace el cliente), pero evita
 * que un payload malicioso deje el config con basura o tamaños absurdos.
 */
function normalizeCampos(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  for (const item of raw.slice(0, MAX_FORM_CAMPOS)) {
    if (!item || typeof item !== "object") continue
    const id = String(item.id ?? "").trim().slice(0, MAX_FORM_ID)
    if (!id) continue
    const campo = {
      id,
      kind: String(item.kind ?? "").trim().slice(0, 20),
      step: Number(item.step),
      label: String(item.label ?? "").trim().slice(0, MAX_FORM_LABEL),
      placeholder: String(item.placeholder ?? "").trim().slice(0, 160),
      placeholderOption: String(item.placeholderOption ?? "").trim().slice(0, MAX_FORM_LABEL),
      hint: String(item.hint ?? "").trim().slice(0, MAX_FORM_TEXT),
      required: item.required === true,
      visible: item.visible !== false,
      span: item.span === 2 ? 2 : 1,
    }
    const options = normalizeOptions(item.options)
    if (options) campo.options = options
    out.push(campo)
  }
  return out
}

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
}

/**
 * Pasa un ítem de la config por los mismos filtros que la entrada del panel.
 * Sirve para los ítems que nunca pasaron por `updateItem` (por ejemplo los
 * que ya estaban guardados antes de que existieran estos campos) y para
 * dejar de exponer al cliente datos con formato raro.
 */
function sanitizeItem(item) {
  const out = { ...item }
  for (const [key, max] of Object.entries(TEXT_LIMITS)) {
    if (typeof out[key] === "string") out[key] = out[key].trim().slice(0, max)
    else if (out[key] === undefined || out[key] === null) delete out[key]
  }
  if (out.category !== undefined && !VALID_CATEGORIES.has(out.category)) delete out.category
  // La lápida solo se propaga como el literal `true`: nada más la escribe.
  if (out.removed !== true) delete out.removed
  if (Array.isArray(out.syllabus)) out.syllabus = normalizeSyllabus(out.syllabus)
  if (Array.isArray(out.teachers)) out.teachers = normalizeTeachers(out.teachers)
  if (Array.isArray(out.aniosDivisiones)) out.aniosDivisiones = normalizeAniosDivisiones(out.aniosDivisiones)
  if (Array.isArray(out.campos)) out.campos = normalizeCampos(out.campos)
  if (Array.isArray(out.salidaLaboral)) out.salidaLaboral = normalizeList(out.salidaLaboral)
  if (Array.isArray(out.perfilEgresado)) out.perfilEgresado = normalizeList(out.perfilEgresado)
  return out
}

/**
 * Las fotos de los docentes y el video van al bucket público, así que
 * necesitan la URL pública y no la clave cruda que se guarda.
 */
function resolveItemAssets(item) {
  const out = { ...item }
  if (typeof out.image === "string" && out.image) out.image = resolveAssetUrl(out.image)
  if (typeof out.video === "string" && out.video) out.video = resolveAssetUrl(out.video)
  if (Array.isArray(out.teachers)) {
    out.teachers = out.teachers.map((t) =>
      t && typeof t.image === "string" && t.image ? { ...t, image: resolveAssetUrl(t.image) } : t,
    )
  }
  return out
}

function mergeWithDefaults(saved) {
  const defaults = buildDefaults()
  const out = {}
  for (const id of Object.keys(defaults)) {
    const s = saved[id]
    // Lápida: el admin lo eliminó, así que el default no se vuelve a ofrecer.
    if (s?.removed) continue
    const item = sanitizeItem(s || {})
    // Banners de cursos: públicos a propósito, así que no llevan firma.
    item.image = s && typeof s.image === "string" && s.image ? item.image : defaults[id].image
    item.available = s && typeof s.available === "boolean" ? s.available : defaults[id].available
    out[id] = resolveItemAssets(item)
  }
  for (const id of Object.keys(saved || {})) {
    if (out[id] || DEFAULT_IDS.has(id)) continue
    if (saved[id]?.removed) continue
    // Las carreras y cursos que se agregaron desde el panel no están en los
    // defaults, así que se mergean tal cual vinieron.
    out[id] = resolveItemAssets(sanitizeItem(saved[id]))
  }
  return out
}

function readFile() {
  ensureDir()
  if (!fs.existsSync(FILE)) return {}
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"))
  } catch {
    return {}
  }
}

function writeFile(map) {
  ensureDir()
  const tmp = FILE + ".tmp"
  fs.writeFileSync(tmp, JSON.stringify(map, null, 2), "utf8")
  fs.renameSync(tmp, FILE)
}

/**
 * Mapa guardado, sin sanear y sin filtrar: incluye las lápidas de los ítems
 * eliminados, que `getConfig` esconde pero que hay que conservar para no
 * resucitar un curso borrado al guardar cualquier otra cosa.
 */
/*
 * Con Supabase el mapa también se cachea, pero por poco tiempo. Cada
 * inscripción y cada visita al home leían la tabla entera; con muchas en
 * paralelo eran cientos de consultas iguales. Hay una sola instancia de la
 * API, así que las escrituras del panel invalidan el caché en el acto y el
 * TTL solo cubre cambios hechos a mano en la base.
 *
 * Las lecturas que llegan juntas comparten la misma consulta en vuelo.
 */
const REMOTE_CACHE_TTL_MS = 30 * 1000
let remoteCache = null
let remoteCacheAt = 0
let remoteInFlight = null

async function fetchRemoteStored() {
  try {
    const { data, error } = await supabase.from(TABLE).select("id, data")
    if (error) {
      console.warn("[supabase] no se pudo leer la tabla site_config, usando configuración por defecto:", error.message)
      return null
    }
    const saved = {}
    for (const row of data || []) saved[row.id] = row.data || {}
    return saved
  } catch (err) {
    console.warn("[supabase] error inesperado en getConfig:", err.message)
    return null
  }
}

function invalidateRemoteCache() {
  remoteCache = null
  remoteCacheAt = 0
}

async function readStored() {
  if (supabaseEnabled) {
    if (remoteCache && Date.now() - remoteCacheAt < REMOTE_CACHE_TTL_MS) return remoteCache
    if (!remoteInFlight) {
      remoteInFlight = fetchRemoteStored().finally(() => {
        remoteInFlight = null
      })
    }
    const fresh = await remoteInFlight
    // Si la lectura falló, se sigue usando la última buena (aunque esté
    // vencida) antes que caer a la configuración por defecto. El error no se
    // cachea: el próximo pedido vuelve a intentar.
    if (!fresh) return remoteCache || {}
    remoteCache = fresh
    remoteCacheAt = Date.now()
    return fresh
  }

  if (!cache) cache = readFile()
  return cache
}

function buildConfig(stored) {
  const merged = mergeWithDefaults(stored)
  // Las opciones del formulario no son un curso: se devuelven aparte para que
  // no se filtren como si fueran una carrera en el cliente.
  delete merged[FORM_OPTIONS_KEY]
  delete merged[CONTRACT_KEY]
  delete merged[COURSE_CONTRACT_KEY]
  return merged
}

export async function getConfig() {
  return buildConfig(await readStored())
}

/**
 * Config publicada al cliente. Es `getConfig` más las lápidas de los ítems
 * eliminados: el cliente las necesita para no volver a mostrar los cursos que
 * también existen hardcodeados en `CAREER_DATA` (`getCareers` los filtra con
 * `removed`). `getConfig` las sigue escondiendo para uso interno, así el panel
 * y los PUT no tratan un curso borrado como si todavía existiera.
 */
export async function getPublicConfig() {
  const stored = await readStored()
  const merged = buildConfig(stored)
  for (const [id, data] of Object.entries(stored)) {
    if (data?.removed === true) merged[id] = { removed: true, available: false }
  }
  return merged
}

/**
 * Opciones del formulario de inscripción. Si nunca se guardaron, se ofrecen
 * los años por defecto; si se guardaron pero quedaron vacíos, se vuelve a los
 * defaults para no dejar el select sin ninguna opción.
 *
 * También responde a la versión anterior, que guardaba las opciones de años
 * sueltas en `aniosDivisiones` y todavía no tenía el esquema de campos.
 */
export async function getFormOptions() {
  const stored = (await readStored())[FORM_OPTIONS_KEY] || {}
  const campos = normalizeCampos(stored.campos)
  const out = { campos }
  if (!campos.length && Array.isArray(stored.aniosDivisiones)) {
    out.aniosDivisiones = normalizeAniosDivisiones(stored.aniosDivisiones)
  }
  return out
}

/** Guarda el esquema del formulario. Exige al menos un campo. */
export async function updateFormOptions(patch) {
  const campos = normalizeCampos(patch?.campos)
  if (!campos.length) {
    throw new PublicError("El formulario no puede quedar vacío.", 400)
  }
  const saved = await updateItem(FORM_OPTIONS_KEY, { campos })
  return { campos: normalizeCampos(saved?.campos) }
}

/* ---------- contrato personalizado ---------- */

const MAX_CONTRACT_CLAUSES = 60
const MAX_CONTRACT_ITEMS = 60
const MAX_CONTRACT_TEXT = 6000

const clip = (value, max = MAX_CONTRACT_TEXT) => String(value ?? "").replace(/\r/g, "").trim().slice(0, max)

/**
 * Valida el contrato que armó el panel a partir del .docx. Se normaliza acá
 * (y no se confía en el cliente) porque lo lee la API pública y lo dibuja el
 * generador de PDF: tiene que tener siempre la forma esperada.
 */
export function normalizeContract(raw) {
  if (!raw || typeof raw !== "object") return null
  const header = Array.isArray(raw.header) ? raw.header.slice(0, 3).map((h) => clip(h, 200)) : []
  while (header.length < 3) header.push("")
  const intro = clip(raw.intro)
  const clauses = (Array.isArray(raw.clauses) ? raw.clauses : [])
    .slice(0, MAX_CONTRACT_CLAUSES)
    .map((c) => {
      const clause = { heading: clip(c?.heading) }
      const items = (Array.isArray(c?.items) ? c.items : []).slice(0, MAX_CONTRACT_ITEMS).map((i) => clip(i)).filter(Boolean)
      if (items.length) clause.items = items
      const body = clip(c?.body, MAX_CONTRACT_TEXT * 2)
      if (body) clause.body = body
      return clause
    })
    .filter((c) => c.heading || c.items || c.body)
  if (!intro && !clauses.length) return null
  const firmaLines = (Array.isArray(raw.firmaLines) ? raw.firmaLines : []).slice(0, 6).map((l) => clip(l, 120)).filter(Boolean)
  const out = { header, intro, clauses, firmaLines }
  const fileName = clip(raw.fileName, 200)
  if (fileName) out.fileName = fileName
  return out
}

/** Contrato subido por el admin para ese tipo, o null si se usa el que viene en el código. */
export async function getContract(kind = "carrera") {
  const stored = (await readStored())[CONTRACT_KEYS[parseContractKind(kind)]]
  return normalizeContract(stored?.content)
}

export async function updateContract(raw, kind = "carrera") {
  const content = normalizeContract(raw)
  if (!content) throw new PublicError("El contrato no tiene contenido para guardar.", 400)
  const saved = await updateItem(CONTRACT_KEYS[parseContractKind(kind)], { content, updatedAt: new Date().toISOString() })
  return normalizeContract(saved?.content)
}

/** Vuelve al contrato por defecto de ese tipo. */
export async function resetContract(kind = "carrera") {
  const key = CONTRACT_KEYS[parseContractKind(kind)]
  const stored = await readStored()
  if (!stored[key]) return
  await removeStored(key)
}

/**
 * Guarda (o pisa) un ítem del mapa.
 * Se escribe sobre el mapa guardado y no sobre la vista que devuelve
 * `getConfig`: esa ya viene filtrada y sin lápidas, así que guardarla tal cual
 * borraría de un plumazo las eliminaciones y los ítems sin datos guardados.
 */
async function writeStored(id, data) {
  if (!supabaseEnabled) {
    const stored = await readStored()
    cache = { ...stored, [id]: data }
    writeFile(cache)
    return data
  }

  const { data: saved, error } = await supabase
    .from(TABLE)
    .upsert({ id, data, updated_at: new Date().toISOString() })
    .select("id, data")
    .single()
  invalidateRemoteCache()
  if (error) {
    console.error("[supabase] no se pudo guardar la configuración:", error.message)
    throw new PublicError("No se pudo guardar la configuración del sitio.", 503)
  }
  return saved?.data || data
}

/** Quita la fila de un ítem que se creó desde el panel. */
async function removeStored(id) {
  if (!supabaseEnabled) {
    const stored = await readStored()
    cache = { ...stored }
    delete cache[id]
    writeFile(cache)
    return
  }

  const { error } = await supabase.from(TABLE).delete().eq("id", id)
  invalidateRemoteCache()
  if (error) {
    console.error("[supabase] no se pudo eliminar la configuración:", error.message)
    throw new PublicError("No se pudo eliminar el curso del sitio.", 503)
  }
}

export async function updateItem(id, patch) {
  const stored = await readStored()
  const saved = stored[id]
  // Una lápida no se pisa con el merge: si el admin vuelve a crear un curso con
  // el mismo id, arranca de cero en vez de quedar marcado como eliminado.
  const previous = saved && !saved.removed ? saved : {}
  const merged = { ...previous, ...patch }
  return writeStored(id, merged)
}

/**
 * Elimina un curso o una carrera de la configuración.
 *
 * Devuelve false cuando el id no existe, para que la ruta pueda responder 404.
 * Los ids que vienen por defecto no se borran del mapa: se marcan con
 * `removed`, porque `mergeWithDefaults` los volvería a crear.
 */
export async function deleteItem(id) {
  const stored = await readStored()
  const saved = stored[id]
  if (!saved && !DEFAULT_IDS.has(id)) return false

  if (DEFAULT_IDS.has(id)) await writeStored(id, { ...(saved || {}), removed: true })
  else await removeStored(id)
  return true
}

export { normalizeList, normalizeSyllabus, normalizeTeachers, normalizeAniosDivisiones, normalizeCampos, TEXT_LIMITS, VALID_CATEGORIES }
