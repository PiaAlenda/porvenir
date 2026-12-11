import type { Alumno } from "@/api"
import type { CertificadoPDFProps } from "./CertificadoPDFDocument"

export interface CertificadoDatos {
    curso: string
    /** Fechas ISO (yyyy-mm-dd); vacías si no se cargaron. */
    desde: string
    hasta: string
    horas: string
    firmaCargo: string
    firmaNombre: string
    /** Fecha de emisión ISO. */
    emision: string
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"]

function parse(iso: string): Date | null {
    if (!iso) return null
    const d = new Date(`${iso}T12:00:00`)
    return Number.isNaN(d.getTime()) ? null : d
}

/** "5 de setiembre" (+ " de 2026" si conAnio). */
function fechaLarga(d: Date, conAnio = true): string {
    return `${d.getDate()} de ${MESES[d.getMonth()]}${conAnio ? ` de ${d.getFullYear()}` : ""}`
}

/** "26287348" -> "26.287.348". Si trae letras se deja como está. */
function dniConPuntos(dni: string): string {
    const limpio = (dni || "").replace(/\./g, "").trim()
    return /^\d+$/.test(limpio) ? limpio.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : dni
}

/** "PEREZ juan" -> "Perez Juan". */
function capitalizar(texto: string): string {
    return texto
        .toLocaleLowerCase("es")
        .replace(/(^|[\s'-])(\p{L})/gu, (_, sep: string, letra: string) => sep + letra.toLocaleUpperCase("es"))
}

function sinAcentos(texto: string): string {
    return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
}

export function textoCertificado(alumno: Alumno, d: CertificadoDatos): string {
    const nombre = capitalizar(`${alumno.apellido || ""} ${alumno.nombre || ""}`.trim())
    const sujeto = alumno.c_sexo === "F" ? "la alumna" : alumno.c_sexo === "M" ? "el alumno" : "el/la alumno/a"
    const dni = alumno.numeroDocumento ? `, DNI ${dniConPuntos(alumno.numeroDocumento)}` : ""

    let periodo = ""
    const desde = parse(d.desde)
    const hasta = parse(d.hasta)
    if (desde && hasta) {
        const mismoAnio = desde.getFullYear() === hasta.getFullYear()
        periodo = ` desde el ${fechaLarga(desde, !mismoAnio)} al ${fechaLarga(hasta)}`
    } else if (desde) {
        periodo = ` desde el ${fechaLarga(desde)}`
    } else if (hasta) {
        periodo = ` hasta el ${fechaLarga(hasta)}`
    }
    const horas = d.horas.trim() ? `${periodo ? "," : ""} con un total de ${d.horas.trim()} horas reloj` : ""

    return (
        `Se certifica que ${sujeto} ${nombre}${dni}, ha cursado y cumplido con las instancias ` +
        `necesarias para aprobar el curso “${d.curso.trim()}”${periodo}${horas}.`
    )
}

function propsCertificado(alumno: Alumno, datos: CertificadoDatos): CertificadoPDFProps {
    const emision = parse(datos.emision) ?? new Date()
    return {
        fondo: `${window.location.origin}/img/certificado-fondo.jpg`,
        lugarFecha: `San Juan ${fechaLarga(emision)}`,
        curso: datos.curso.trim(),
        nombreTitulo: sinAcentos(`${alumno.apellido || ""} ${alumno.nombre || ""}`.trim()).toUpperCase(),
        texto: textoCertificado(alumno, datos),
        firmaCargo: datos.firmaCargo.trim(),
        firmaNombre: datos.firmaNombre.trim(),
    }
}

async function cargarRenderer() {
    const [{ pdf }, { default: CertificadoPDFDocument }] = await Promise.all([
        import("@react-pdf/renderer"),
        import("./CertificadoPDFDocument"),
    ])
    return (alumno: Alumno, datos: CertificadoDatos) => pdf(<CertificadoPDFDocument {...propsCertificado(alumno, datos)} />).toBlob()
}

function descargar(blob: Blob, nombre: string): void {
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = nombre
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function nombreArchivo(texto: string): string {
    return sinAcentos(texto).replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "")
}

export async function downloadCertificadoPdf(alumno: Alumno, datos: CertificadoDatos): Promise<void> {
    const render = await cargarRenderer()
    const blob = await render(alumno, datos)
    descargar(blob, `${nombreArchivo(alumno.apellido || "alumno") || "alumno"}_certificado.pdf`)
}

/**
 * Genera el diploma de cada alumno y los baja todos juntos en un .zip
 * (un PDF por alumno, nombrado Apellido_Nombre_DNI.pdf).
 */
export async function downloadCertificadosZip(
    alumnos: Alumno[],
    datos: CertificadoDatos,
    onProgress?: (hechos: number, total: number) => void,
): Promise<void> {
    const [render, { default: JSZip }] = await Promise.all([cargarRenderer(), import("jszip")])
    const zip = new JSZip()
    const usados = new Set<string>()
    for (let i = 0; i < alumnos.length; i++) {
        const a = alumnos[i]
        const base = nombreArchivo(`${a.apellido || ""} ${a.nombre || ""} ${a.numeroDocumento || ""}`) || "alumno"
        let nombre = base
        for (let n = 2; usados.has(nombre); n++) nombre = `${base}_${n}`
        usados.add(nombre)
        zip.file(`${nombre}.pdf`, await render(a, datos))
        onProgress?.(i + 1, alumnos.length)
    }
    const blob = await zip.generateAsync({ type: "blob" })
    descargar(blob, `Diplomas_${nombreArchivo(datos.curso) || "curso"}.zip`)
}
