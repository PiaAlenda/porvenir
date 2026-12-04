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

export async function downloadCertificadoPdf(alumno: Alumno, datos: CertificadoDatos): Promise<void> {
    const emision = parse(datos.emision) ?? new Date()
    const props: CertificadoPDFProps = {
        fondo: `${window.location.origin}/img/certificado-fondo.jpg`,
        lugarFecha: `San Juan ${fechaLarga(emision)}`,
        curso: datos.curso.trim(),
        nombreTitulo: sinAcentos(`${alumno.apellido || ""} ${alumno.nombre || ""}`.trim()).toUpperCase(),
        texto: textoCertificado(alumno, datos),
        firmaCargo: datos.firmaCargo.trim(),
        firmaNombre: datos.firmaNombre.trim(),
    }
    const [{ pdf }, { default: CertificadoPDFDocument }] = await Promise.all([
        import("@react-pdf/renderer"),
        import("./CertificadoPDFDocument"),
    ])
    const blob = await pdf(<CertificadoPDFDocument {...props} />).toBlob()
    const url = URL.createObjectURL(blob)
    const safeName = (alumno.apellido || "alumno").replace(/[^a-zA-Z0-9]+/g, "_")
    const link = document.createElement("a")
    link.href = url
    link.download = `${safeName}_certificado.pdf`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}
