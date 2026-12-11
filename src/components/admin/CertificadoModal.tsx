import { useEffect, useState } from "react"
import { Award, Loader2, X } from "lucide-react"
import type { Alumno, CursoConfig } from "@/api"
import { downloadCertificadoPdf, downloadCertificadosZip, textoCertificado, type CertificadoDatos } from "@/pdf/downloadCertificado"

interface Props {
    /** Uno = un PDF; varios = un .zip con el diploma de cada uno. */
    alumnos: Alumno[]
    curso?: CursoConfig
    onClose: () => void
}

/** Lo cargado para un curso se recuerda, así no se tipea de nuevo para cada alumno. */
const storageKey = (curso: string) => `admin:certificado:${curso}`

function hoy(): string {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function datosIniciales(alumno: Alumno, curso?: CursoConfig): CertificadoDatos {
    const titulo = alumno.courseTitle || curso?.title || ""
    const base: CertificadoDatos = {
        curso: titulo,
        desde: "",
        hasta: "",
        horas: "",
        firmaCargo: "Profesora",
        firmaNombre: curso?.teachers?.[0]?.name || curso?.teacher || "",
        emision: hoy(),
    }
    try {
        const guardado = JSON.parse(localStorage.getItem(storageKey(titulo)) || "{}")
        const { desde, hasta, horas, firmaCargo, firmaNombre } = guardado
        return {
            ...base,
            ...(typeof desde === "string" && { desde }),
            ...(typeof hasta === "string" && { hasta }),
            ...(typeof horas === "string" && { horas }),
            ...(typeof firmaCargo === "string" && firmaCargo && { firmaCargo }),
            ...(typeof firmaNombre === "string" && firmaNombre && { firmaNombre }),
        }
    } catch {
        return base
    }
}

const inputClass =
    "w-full h-11 px-3 rounded-xl border border-gray-200 bg-white text-sm font-medium focus:outline-none focus:ring-4 focus:ring-[#4d0706]/5 focus:border-[#4d0706]"
const labelClass = "block text-[11px] font-black uppercase tracking-widest text-gray-500 mb-1.5"

export default function CertificadoModal({ alumnos, curso, onClose }: Props) {
    const alumno = alumnos[0]
    const lote = alumnos.length > 1
    const [datos, setDatos] = useState<CertificadoDatos>(() => datosIniciales(alumno, curso))
    const [generando, setGenerando] = useState(false)
    const [progreso, setProgreso] = useState<{ hechos: number; total: number } | null>(null)
    const [error, setError] = useState("")

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !generando) onClose()
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [onClose, generando])

    const set = (campo: keyof CertificadoDatos) => (e: React.ChangeEvent<HTMLInputElement>) =>
        setDatos((d) => ({ ...d, [campo]: e.target.value }))

    const generar = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!datos.curso.trim()) {
            setError("Falta el nombre del curso.")
            return
        }
        setGenerando(true)
        setError("")
        try {
            const { desde, hasta, horas, firmaCargo, firmaNombre } = datos
            localStorage.setItem(storageKey(datos.curso.trim()), JSON.stringify({ desde, hasta, horas, firmaCargo, firmaNombre }))
            if (lote) await downloadCertificadosZip(alumnos, datos, (hechos, total) => setProgreso({ hechos, total }))
            else await downloadCertificadoPdf(alumno, datos)
            onClose()
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo generar el certificado")
        } finally {
            setGenerando(false)
            setProgreso(null)
        }
    }

    return (
        <div className="fixed inset-0 z-[100] overflow-hidden bg-black/50" onClick={() => !generando && onClose()}>
            <div className="flex h-full items-center justify-center p-4">
                <form
                    onSubmit={generar}
                    onClick={(e) => e.stopPropagation()}
                    className="bg-white rounded-3xl shadow-2xl p-6 w-full max-w-lg max-h-full overflow-y-auto my-auto space-y-4"
                >
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h3 className="text-lg font-black text-gray-900">{lote ? "Diplomas de los aprobados" : "Certificado de aprobación"}</h3>
                            <p className="text-sm text-gray-500 font-medium mt-1">
                                {lote
                                    ? `${alumnos.length} alumnos aprobados · se descarga un .zip con un PDF por alumno`
                                    : `${alumno.apellido}, ${alumno.nombre} · DNI ${alumno.numeroDocumento}`}
                            </p>
                        </div>
                        <button type="button" onClick={onClose} aria-label="Cerrar" className="w-9 h-9 grid place-items-center rounded-xl text-gray-400 hover:bg-gray-100 cursor-pointer">
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    <div>
                        <label className={labelClass} htmlFor="cert-curso">Curso</label>
                        <input id="cert-curso" value={datos.curso} onChange={set("curso")} className={inputClass} required />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass} htmlFor="cert-desde">Desde</label>
                            <input id="cert-desde" type="date" value={datos.desde} onChange={set("desde")} className={inputClass} />
                        </div>
                        <div>
                            <label className={labelClass} htmlFor="cert-hasta">Hasta</label>
                            <input id="cert-hasta" type="date" value={datos.hasta} onChange={set("hasta")} className={inputClass} />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass} htmlFor="cert-horas">Horas reloj</label>
                            <input id="cert-horas" inputMode="numeric" value={datos.horas} onChange={set("horas")} placeholder="Ej: 34" className={inputClass} />
                        </div>
                        <div>
                            <label className={labelClass} htmlFor="cert-emision">Fecha del certificado</label>
                            <input id="cert-emision" type="date" value={datos.emision} onChange={set("emision")} className={inputClass} />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass} htmlFor="cert-cargo">Cargo de la firma</label>
                            <input id="cert-cargo" value={datos.firmaCargo} onChange={set("firmaCargo")} className={inputClass} />
                        </div>
                        <div>
                            <label className={labelClass} htmlFor="cert-firma">Nombre</label>
                            <input id="cert-firma" value={datos.firmaNombre} onChange={set("firmaNombre")} className={inputClass} />
                        </div>
                    </div>

                    <p className="text-xs text-gray-500 leading-relaxed bg-gray-50 rounded-xl p-3">
                        {lote && <span className="block font-bold text-gray-600 mb-1">Ejemplo (primer alumno):</span>}
                        {textoCertificado(alumno, datos)}
                    </p>

                    {error && <p className="text-sm font-bold text-red-600">{error}</p>}

                    <div className="flex items-center justify-end gap-3 pt-1">
                        <button type="button" onClick={onClose} className="px-5 py-3 rounded-xl text-sm font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 cursor-pointer">
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={generando}
                            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-black text-white bg-[#4d0706] hover:bg-[#3a0504] disabled:opacity-60 cursor-pointer"
                        >
                            {generando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Award className="w-4 h-4" />}
                            {progreso ? `Generando ${progreso.hechos}/${progreso.total}...` : lote ? `Descargar ${alumnos.length} diplomas` : "Descargar PDF"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}
