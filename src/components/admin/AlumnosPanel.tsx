import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Award, CalendarDays, Check, ZoomIn, ZoomOut, ChevronDown, ChevronLeft, ChevronRight, FileText, FileSpreadsheet, Mail, MoreVertical, Pencil, Phone, Trash2, RotateCw, RefreshCw, Loader2, Users, Search, GraduationCap, X } from "lucide-react"
import { api, type Alumno } from "@/api"
import { sexoLabel } from "@/components/features/home/form/options"
import { extrasConEtiqueta } from "@/components/features/home/form/formSchema"
import { ETIQUETAS_CORTAS, PREGUNTAS_FICHA, textoRespuesta } from "@/components/features/home/form/fichaMedica"
import AlumnoEditModal from "./AlumnoEditModal"
import CertificadoModal from "./CertificadoModal"
import { downloadContractPdf } from "@/pdf/downloadContract"
import { downloadInscripcionXlsx } from "@/lib/excelExport"
import { activeIds, useSiteConfig } from "@/siteConfig"

interface Props {
    token: string
}

type StatId = "total" | "mostrando" | "sinAsignar"

/** Valor del filtro de carrera para "lo que no tiene nada asignado". */
const SIN_ASIGNAR = "__sin_asignar__"

/** Inscripciones por página. */
const PAGE_SIZE = 10

const VISTA_KEY = "admin:inscripciones:vista"

/** Página, búsqueda y filtro guardados en la sesión (sobreviven a la recarga). */
function leerVista(): { page: number; search: string; career: string } {
    try {
        const v = JSON.parse(sessionStorage.getItem(VISTA_KEY) || "{}")
        return {
            page: Number.isInteger(v.page) && v.page > 0 ? v.page : 1,
            search: typeof v.search === "string" ? v.search : "",
            career: typeof v.career === "string" ? v.career : "",
        }
    } catch {
        return { page: 1, search: "", career: "" }
    }
}

/** El formulario acepta PDF: un `<img>` no los puede mostrar. */
function esPdf(src: string) {
    try {
        return new URL(src, window.location.origin).pathname.toLowerCase().endsWith(".pdf")
    } catch {
        return /\.pdf(\?|#|$)/i.test(src)
    }
}

/**
 * Vista previa de un adjunto. Las URLs firmadas vencen a los 10 minutos: si la
 * imagen no carga se pide una vez la lista de nuevo (`onExpired`) para obtener
 * URLs frescas, y si sigue fallando se muestra el aviso con el link directo.
 */
function Adjunto({ src, alt, onExpired }: { src: string; alt: string; onExpired: () => void }) {
    const [failed, setFailed] = useState(false)
    const retried = useRef(false)

    // Llegó una URL nueva (recarga): se vuelve a intentar.
    useEffect(() => setFailed(false), [src])

    const handleError = () => {
        if (!retried.current) {
            retried.current = true
            onExpired()
            return
        }
        setFailed(true)
    }

    if (esPdf(src)) {
        return (
            <div className="space-y-2">
                <div className="relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
                    <iframe src={src} title={alt} className="h-full w-full pointer-events-none" />
                </div>
                <a href={src} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4d0706] hover:underline">
                    <FileText className="w-3.5 h-3.5" />
                    Abrir PDF
                </a>
            </div>
        )
    }

    if (failed) {
        return (
            <div className="mx-auto aspect-square w-full max-w-xs rounded-lg border border-dashed border-gray-300 bg-gray-50 grid place-items-center p-4 text-center">
                <div className="space-y-2">
                    <p className="text-xs font-medium text-gray-500">No se pudo cargar la imagen.</p>
                    <a href={src} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#4d0706] hover:underline">
                        Abrir archivo
                    </a>
                </div>
            </div>
        )
    }

    return <RotatableImage src={src} alt={alt} onError={handleError} />
}

function RotatableImage({ src, alt, onError }: { src: string; alt: string; onError?: () => void }) {
    const [deg, setDeg] = useState(0)
    const [open, setOpen] = useState(false)
    const [zoom, setZoom] = useState(1)
    const [pan, setPan] = useState({ x: 0, y: 0 })
    const [dragging, setDragging] = useState(false)
    const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
    const changeZoom = (z: number) => {
        const nz = Math.min(5, Math.max(1, z))
        setZoom(nz)
        if (nz === 1) setPan({ x: 0, y: 0 })
    }
    const closeViewer = () => {
        setOpen(false)
        setZoom(1)
        setPan({ x: 0, y: 0 })
    }
    const sideways = Math.abs(deg / 90) % 2 === 1
    return (
        <div className="space-y-2">
            {open && (
                <div className="fixed inset-0 z-[120] bg-black/90 flex flex-col" onClick={closeViewer}>
                    <div className="shrink-0 flex items-center justify-end gap-2 p-2" onClick={(e) => e.stopPropagation()}>
                        <button
                            type="button"
                            onClick={() => changeZoom(zoom - 0.5)}
                            disabled={zoom <= 1}
                            title="Alejar"
                            className="p-2 rounded-lg text-white bg-white/15 hover:bg-white/25 disabled:opacity-40 cursor-pointer transition-colors"
                        >
                            <ZoomOut className="w-5 h-5" />
                        </button>
                        <span className="text-xs font-bold text-white/80 w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
                        <button
                            type="button"
                            onClick={() => changeZoom(zoom + 0.5)}
                            disabled={zoom >= 5}
                            title="Acercar"
                            className="p-2 rounded-lg text-white bg-white/15 hover:bg-white/25 disabled:opacity-40 cursor-pointer transition-colors"
                        >
                            <ZoomIn className="w-5 h-5" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setDeg((d) => d + 90)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold text-white bg-white/15 hover:bg-white/25 cursor-pointer transition-colors"
                        >
                            <RotateCw className="w-4 h-4" />
                            Girar
                        </button>
                        <button
                            type="button"
                            onClick={closeViewer}
                            title="Cerrar"
                            className="p-2 rounded-lg text-white bg-white/15 hover:bg-white/25 cursor-pointer transition-colors"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                    <div
                        className="flex-1 min-h-0 grid place-items-center overflow-hidden p-2"
                        onWheel={(e) => changeZoom(zoom + (e.deltaY < 0 ? 0.25 : -0.25))}
                    >
                        <img
                            src={src}
                            alt={alt}
                            draggable={false}
                            onClick={(e) => e.stopPropagation()}
                            onDoubleClick={() => changeZoom(zoom > 1 ? 1 : 2)}
                            onPointerDown={(e) => {
                                if (zoom <= 1) return
                                e.currentTarget.setPointerCapture(e.pointerId)
                                dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }
                                setDragging(true)
                            }}
                            onPointerMove={(e) => {
                                const d = dragRef.current
                                if (d) setPan({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y })
                            }}
                            onPointerUp={() => {
                                dragRef.current = null
                                setDragging(false)
                            }}
                            className={`object-contain select-none touch-none ${dragging ? "" : "transition-transform duration-300"} ${zoom > 1 ? (dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in"}`}
                            style={{
                                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${deg}deg)`,
                                maxWidth: sideways ? "calc(100vh - 5rem)" : "calc(100vw - 1rem)",
                                maxHeight: sideways ? "calc(100vw - 1rem)" : "calc(100vh - 5rem)",
                            }}
                        />
                    </div>
                </div>
            )}
            <div className="relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-lg border border-gray-200 bg-white">
                <img
                    src={src}
                    alt={alt}
                    onError={onError}
                    className="h-full w-full object-contain transition-transform duration-300"
                    style={{ transform: `rotate(${deg}deg)` }}
                />
            </div>
            <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => setOpen(true)} className="text-xs font-bold text-[#4d0706] hover:underline cursor-pointer">
                    Ver imagen completa
                </button>
                <button
                    type="button"
                    onClick={() => setDeg((d) => d + 90)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-[#4d0706] bg-[#4d0706]/5 hover:bg-[#4d0706]/10 cursor-pointer transition-colors"
                >
                    <RotateCw className="w-3.5 h-3.5" />
                    Girar
                </button>
            </div>
        </div>
    )
}

export default function AlumnosPanel({ token }: Props) {
    /** Inscripciones de la página actual (el filtrado y la paginación son del servidor). */
    const [alumnos, setAlumnos] = useState<Alumno[]>([])
    const [total, setTotal] = useState(0)
    const [totalAll, setTotalAll] = useState(0)
    const [unassigned, setUnassigned] = useState(0)
    const [careerTitles, setCareerTitles] = useState<string[]>([])
    const [page, setPage] = useState(() => leerVista().page)
    const [debouncedSearch, setDebouncedSearch] = useState(() => leerVista().search)
    const [reloadKey, setReloadKey] = useState(0)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState("")
    const [editing, setEditing] = useState<Alumno | null>(null)
    const [confirmDelete, setConfirmDelete] = useState<Alumno | null>(null)
    const [search, setSearch] = useState(() => leerVista().search)
    /** Carrera/curso elegido en el desplegable. Vacío = todas. */
    const [careerFilter, setCareerFilter] = useState(() => leerVista().career)
    const [exporting, setExporting] = useState(false)
    const [downloadingId, setDownloadingId] = useState<string | null>(null)
    const [fichaId, setFichaId] = useState<string | null>(null)
    const [expandedStat, setExpandedStat] = useState<StatId | null>(null)
    const [detailAlumno, setDetailAlumno] = useState<Alumno | null>(null)
    const [menuOpen, setMenuOpen] = useState<string | null>(null)
    const [certificado, setCertificado] = useState<Alumno | null>(null)
    const actionsRefs = useRef<Record<string, HTMLDivElement | null>>({})

    const { config, formOptions } = useSiteConfig()

    useEffect(() => {
        if (!menuOpen) return
        const onClick = (e: MouseEvent) => {
            const target = e.target as Node
            const el = actionsRefs.current[menuOpen]
            if (el && !el.contains(target)) setMenuOpen(null)
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setMenuOpen(null)
        }
        document.addEventListener("click", onClick)
        document.addEventListener("keydown", onKey)
        return () => {
            document.removeEventListener("click", onClick)
            document.removeEventListener("keydown", onKey)
        }
    }, [menuOpen])

    useEffect(() => {
        if (!detailAlumno) return
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setDetailAlumno(null)
        }
        document.addEventListener("keydown", onKey)
        return () => document.removeEventListener("keydown", onKey)
    }, [detailAlumno])

    /* La búsqueda espera a que se deje de tipear antes de consultar al servidor. */
    useEffect(() => {
        const t = setTimeout(() => setDebouncedSearch(search.trim()), 350)
        return () => clearTimeout(t)
    }, [search])

    /*
     * Cambiar la búsqueda o el filtro vuelve a la página 1. Se compara contra
     * los valores anteriores (y no "saltear el primer render") para no pisar la
     * página restaurada al recargar.
     */
    const filtrosPrevios = useRef({ q: debouncedSearch, career: careerFilter })
    useEffect(() => {
        const prev = filtrosPrevios.current
        if (prev.q === debouncedSearch && prev.career === careerFilter) return
        filtrosPrevios.current = { q: debouncedSearch, career: careerFilter }
        setPage(1)
    }, [debouncedSearch, careerFilter])

    /* Página, búsqueda y filtro se recuerdan para volver al mismo lugar al recargar. */
    useEffect(() => {
        sessionStorage.setItem(VISTA_KEY, JSON.stringify({ page, search: debouncedSearch, career: careerFilter }))
    }, [page, debouncedSearch, careerFilter])

    const load = useCallback(() => setReloadKey((k) => k + 1), [])

    useEffect(() => {
        let cancelled = false
        setLoading(true)
        setError("")
        api.listInscripcionesPage(token, { page, pageSize: PAGE_SIZE, q: debouncedSearch, career: careerFilter })
            .then((res) => {
                if (cancelled) return
                const pages = Math.max(1, Math.ceil(res.total / PAGE_SIZE))
                if (page > pages) {
                    setPage(pages)
                    return
                }
                setAlumnos(res.items)
                setTotal(res.total)
                setTotalAll(res.totalAll)
                setUnassigned(res.unassigned)
                setCareerTitles(res.careers ?? [])
                setLoading(false)
            })
            .catch((err) => {
                if (cancelled) return
                setError(err instanceof Error ? err.message : "Error al cargar las inscripciones")
                setLoading(false)
            })
        return () => {
            cancelled = true
        }
    }, [token, page, debouncedSearch, careerFilter, reloadKey])

    /* Al recargar, el detalle abierto toma el registro nuevo (URLs firmadas frescas). */
    useEffect(() => {
        setDetailAlumno((d) => (d ? alumnos.find((a) => a.id === d.id) ?? d : d))
    }, [alumnos])

    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

    const handleDelete = async () => {
        if (!confirmDelete) return
        try {
            await api.deleteInscripcion(token, confirmDelete.id)
            load()
        } catch (err) {
            setError(err instanceof Error ? err.message : "Error al eliminar")
        } finally {
            setConfirmDelete(null)
        }
    }

    /** Marcas en curso, por "id:campo". */
    const [guardandoMarca, setGuardandoMarca] = useState<Set<string>>(() => new Set())

    /**
     * Marca o desmarca "inscripto" (pagó) o "aprobado" (aprobó el curso).
     * Optimista: revierte si falla.
     */
    const toggleMarca = async (alumno: Alumno, campo: "inscripto" | "aprobado") => {
        const key = `${alumno.id}:${campo}`
        if (guardandoMarca.has(key)) return
        const nuevo = !alumno[campo]
        const aplicar = (valor: boolean) =>
            setAlumnos((prev) => prev.map((a) => (a.id === alumno.id ? { ...a, [campo]: valor } : a)))

        setError("")
        setGuardandoMarca((prev) => new Set(prev).add(key))
        aplicar(nuevo)
        try {
            await api.updateInscripcion(token, alumno.id, { [campo]: nuevo })
        } catch (err) {
            aplicar(!nuevo)
            setError(err instanceof Error ? err.message : "No se pudo actualizar la inscripción")
        } finally {
            setGuardandoMarca((prev) => {
                const next = new Set(prev)
                next.delete(key)
                return next
            })
        }
    }

    const handleDownloadContrato = async (alumno: Alumno) => {
        if (downloadingId) return
        setDownloadingId(alumno.id)
        setError("")
        try {
            await downloadContractPdf(alumno)
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo generar el contrato")
        } finally {
            setDownloadingId(null)
        }
    }

    const handleDownloadFicha = async (alumno: Alumno) => {
        if (fichaId) return
        setFichaId(alumno.id)
        setMenuOpen(null)
        setError("")
        try {
            await api.downloadFicha(token, alumno.id)
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo generar la ficha")
        } finally {
            setFichaId(null)
        }
    }

    /**
     * Opciones del desplegable de carrera: las que el sitio ofrece (config)
     * más las que ya tienen inscriptos, por si una carrera vieja quedó fuera
     * de la grilla pero sus inscripciones siguen en la base.
     */
    const careerOptions = useMemo(() => {
        const titulos = new Set<string>()
        activeIds(config).forEach((id) => {
            const title = (config[id]?.title || "").trim()
            if (title) titulos.add(title)
        })
        careerTitles.forEach((title) => titulos.add(title))
        return [...titulos].sort((a, b) => a.localeCompare(b, "es"))
    }, [config, careerTitles])

    /** Título de la carrera filtrada, o vacío si no hay filtro. */
    const careerLabel = careerFilter === SIN_ASIGNAR ? "Sin asignar" : careerFilter

    /**
     * Filtro combinado: el desplegable acota por carrera/curso y la caja de
     * texto busca dentro de ese subconjunto (apellido, nombre, documento,
     * CUIL o el nombre de la carrera).
     */
    const filterAlumnos = useCallback(
        (lista: Alumno[]) => {
            const q = search.toLowerCase().trim()
            return lista.filter((a) => {
                const titulo = (a.courseTitle ?? "").trim()

                if (careerFilter === SIN_ASIGNAR && titulo) return false
                if (careerFilter && careerFilter !== SIN_ASIGNAR && titulo !== careerFilter) return false

                if (!q) return true
                return (
                    a.apellido.toLowerCase().includes(q) ||
                    a.nombre.toLowerCase().includes(q) ||
                    a.numeroDocumento.toLowerCase().includes(q) ||
                    a.cuil.toLowerCase().includes(q) ||
                    titulo.toLowerCase().includes(q)
                )
            })
        },
        [search, careerFilter],
    )

    /**
     * Vuelca lo que se está viendo a un .xlsx: con una carrera elegida eso es
     * exactamente "todos los inscriptos de esa carrera" (y con una búsqueda
     * de texto, el recorte más chico que se le pidió).
     */
    const handleDownloadExcel = async () => {
        if (exporting || loading || !total) return
        setExporting(true)
        setError("")
        try {
            // La exportación sí necesita todo el recorte, no solo la página visible.
            const { inscripciones } = await api.listInscripciones(token)
            const filtered = filterAlumnos(inscripciones)
            await downloadInscripcionXlsx({
                careerTitle: careerFilter ? careerLabel : "Todas las carreras",
                registros: filtered.map((a) => ({
                    ...a,
                    // La planilla llama "Carrera o curso" a `careerTitle`; el
                    // dato guardado en la base es `courseTitle`.
                    careerTitle: (a.courseTitle ?? "").trim() || "Sin asignar",
                    // Lo que para el admin es "fecha de inscripción" en la
                    // base se guarda como `createdAt`.
                    fechaInscripcion: a.createdAt || "",
                    // Respuestas de los campos que agregó el admin, en una sola celda.
                    datosAdicionales: extrasConEtiqueta(formOptions.campos, a.extras)
                        .map((e) => `${e.label}: ${e.value}`)
                        .join("; "),
                })),
            })
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo generar el archivo de Excel")
        } finally {
            setExporting(false)
        }
    }

    const limpiarFiltros = () => {
        setSearch("")
        setCareerFilter("")
    }

    const statItems = [
        { id: "total" as const, label: "Total inscriptos", value: totalAll, icon: Users, boxClass: "bg-[#4d0706]/5 text-[#4d0706]" },
        { id: "mostrando" as const, label: "Mostrando", value: alumnos.length, icon: Search, boxClass: "bg-emerald-50 text-emerald-700" },
        { id: "sinAsignar" as const, label: "Sin asignar", value: unassigned, icon: GraduationCap, boxClass: "bg-amber-50 text-amber-700" },
    ]

    const renderStatDetail = (id: StatId) => {
        switch (id) {
            case "total":
                return (
                    <div className="space-y-3">
                        <p className="text-sm text-gray-600 font-medium">
                            Total de inscripciones registradas en la escuela hasta el momento.
                        </p>
                        <div className="flex flex-wrap gap-2">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black text-[#4d0706] bg-[#4d0706]/5">
                                Con curso asignado: {totalAll - unassigned}
                            </span>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black text-amber-700 bg-amber-50">
                                Sin asignar: {unassigned}
                            </span>
                        </div>
                    </div>
                )
            case "mostrando":
                return (
                    <div className="space-y-3">
                        <p className="text-sm text-gray-600 font-medium">
                            Se muestran <strong>{alumnos.length}</strong> en esta página. En total hay <strong>{total}</strong> de <strong>{totalAll}</strong> inscripciones que coinciden.
                        </p>
                        {search.trim() || careerFilter ? (
                            <div className="flex flex-wrap items-center gap-2">
                                {careerFilter && (
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black text-[#4d0706] bg-[#4d0706]/5">
                                        Carrera: {careerLabel}
                                    </span>
                                )}
                                {search.trim() && (
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black text-[#4d0706] bg-[#4d0706]/5">
                                        Búsqueda: "{search.trim()}"
                                    </span>
                                )}
                                <button
                                    onClick={limpiarFiltros}
                                    className="text-xs font-bold text-gray-500 hover:text-[#4d0706] cursor-pointer underline underline-offset-2"
                                >
                                    Limpiar filtros
                                </button>
                            </div>
                        ) : (
                            <p className="text-xs text-gray-400 font-medium">Sin filtros aplicados. Se muestran todas las inscripciones.</p>
                        )}
                    </div>
                )
            case "sinAsignar":
                return (
                    <div className="space-y-3">
                        {unassigned === 0 ? (
                            <p className="text-sm text-gray-600 font-medium">Todos los inscriptos tienen curso o carrera asignada.</p>
                        ) : (
                            <>
                                <p className="text-sm text-gray-600 font-medium">
                                    <strong>{unassigned}</strong> inscriptos todavía no tienen curso o carrera asignada.
                                </p>
                                <button
                                    onClick={() => setCareerFilter(SIN_ASIGNAR)}
                                    className="text-xs font-bold text-[#4d0706] cursor-pointer underline underline-offset-2"
                                >
                                    Ver solo los sin asignar
                                </button>
                            </>
                        )}
                    </div>
                )
        }
    }

    const formatDate = (iso?: string) => {
        if (!iso) return ""
        const d = new Date(iso)
        return d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" })
    }

    const calcAge = (iso?: string) => {
        if (!iso) return null
        const d = new Date(iso)
        if (isNaN(d.getTime()) || d > new Date()) return null
        return Math.floor((new Date().getTime() - d.getTime()) / (365.25 * 24 * 60 * 60 * 1000))
    }

    const renderRow = (a: Alumno) => {
        const initial = `${(a.nombre || "").charAt(0)}${(a.apellido || "").charAt(0)}`.toUpperCase()
        const isMenuOpen = menuOpen === a.id

        return (
            <div key={a.id} className="relative px-3 sm:px-5 py-2.5 sm:py-4">
                <div className="flex items-center gap-2.5 sm:gap-3.5">
                    <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setDetailAlumno(a)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault()
                                setDetailAlumno(a)
                            }
                        }}
                        aria-label={`Detalles de ${a.apellido}, ${a.nombre}`}
                        className="flex items-center gap-2.5 sm:gap-3.5 flex-1 min-w-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4d0706]/40 rounded-xl"
                    >
                        <div className="w-8 h-8 rounded-lg sm:w-10 sm:h-10 sm:rounded-xl shrink-0 flex items-center justify-center text-[11px] sm:text-xs font-black text-[#4d0706] bg-[#4d0706]/5">
                            {initial || "?"}
                        </div>

                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                                <p className="text-[13px] sm:text-sm font-bold text-gray-900 leading-tight truncate">
                                    {a.apellido}, {a.nombre}
                                </p>
                                {a.courseTitle ? (
                                    <span className="inline-flex items-center shrink-0 gap-1 max-w-[40%] px-1.5 py-0.5 rounded-full text-[10px] sm:text-xs font-black text-[#4d0706] bg-[#4d0706]/5">
                                        <GraduationCap className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                                        <span className="truncate">{a.courseTitle}</span>
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center shrink-0 px-1.5 py-0.5 rounded-full text-[10px] sm:text-xs font-black text-amber-700 bg-amber-50">
                                        Sin asignar
                                    </span>
                                )}
                            </div>
                            <p className="text-[11px] sm:text-xs font-medium text-gray-500 leading-tight mt-0.5 truncate">
                                DNI: {a.c_documento} {a.numeroDocumento} | CUIL: {a.cuil}
                            </p>
                            <p className="text-[11px] sm:text-xs font-medium text-gray-400 leading-tight mt-0.5">
                                {formatDate(a.createdAt) || "Sin fecha"}{" "}
                                <span className="text-gray-400">·</span>{" "}
                                <span className="text-[#4d0706] font-bold">Detalles</span>
                            </p>
                        </div>
                    </div>

                    <div ref={(el) => { actionsRefs.current[a.id] = el }} className="relative flex items-center shrink-0">
                        <button
                            type="button"
                            onClick={() => void toggleMarca(a, "inscripto")}
                            disabled={guardandoMarca.has(`${a.id}:inscripto`)}
                            aria-pressed={a.inscripto === true}
                            title={a.inscripto ? "Inscripción confirmada. Tocá para desmarcar." : "Marcar como inscripto (pagó)"}
                            className={`mr-1 sm:mr-2 shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-1 sm:px-2.5 text-[10px] sm:text-[11px] font-black cursor-pointer transition-colors disabled:cursor-wait disabled:opacity-60 ${
                                a.inscripto
                                    ? "bg-green-600 text-white hover:bg-green-700"
                                    : "bg-gray-100 text-gray-400 hover:bg-gray-200 hover:text-gray-500"
                            }`}
                        >
                            <Check className="w-3 h-3" />
                            Inscripto
                        </button>
                        <button
                            type="button"
                            onClick={() => void toggleMarca(a, "aprobado")}
                            disabled={guardandoMarca.has(`${a.id}:aprobado`)}
                            aria-pressed={a.aprobado === true}
                            title={a.aprobado ? "Aprobó el curso. Tocá para desmarcar." : "Marcar como aprobado (habilita el certificado)"}
                            className={`mr-1 sm:mr-2 shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-1 sm:px-2.5 text-[10px] sm:text-[11px] font-black cursor-pointer transition-colors disabled:cursor-wait disabled:opacity-60 ${
                                a.aprobado
                                    ? "bg-[#4d0706] text-white hover:bg-[#3a0504]"
                                    : "bg-gray-100 text-gray-400 hover:bg-gray-200 hover:text-gray-500"
                            }`}
                        >
                            <Award className="w-3 h-3" />
                            Aprobado
                        </button>
                        <button
                            onClick={() => {
                                setMenuOpen(null)
                                setConfirmDelete(a)
                            }}
                            title="Eliminar"
                            aria-label={`Eliminar inscripción de ${a.apellido}, ${a.nombre}`}
                            className="w-8 h-8 sm:w-11 sm:h-11 grid place-items-center rounded-xl text-red-500 hover:bg-red-50 cursor-pointer transition-colors"
                        >
                            <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        </button>
                        <button
                            onClick={(e) => {
                                e.stopPropagation()
                                setMenuOpen(isMenuOpen ? null : a.id)
                            }}
                            title="Más acciones"
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            className={`w-8 h-8 sm:w-11 sm:h-11 grid place-items-center rounded-xl cursor-pointer transition-colors ${
                                isMenuOpen ? "bg-gray-100 text-[#4d0706]" : "text-gray-500 hover:bg-gray-100 hover:text-[#4d0706]"
                            }`}
                        >
                            <MoreVertical className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        </button>

                        {isMenuOpen && (
                            <div className="absolute right-3 top-14 z-30 w-48 bg-white border border-gray-200 rounded-xl shadow-xl shadow-gray-200/50 p-1.5">
                                {downloadingId === a.id && (
                                    <div className="flex items-center gap-2 px-3 py-2.5 text-xs font-black text-gray-400">
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        Generando contrato...
                                    </div>
                                )}
                                <button
                                    onClick={() => {
                                        setMenuOpen(null)
                                        handleDownloadContrato(a)
                                    }}
                                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-bold text-[#4d0706] hover:bg-[#4d0706]/5 cursor-pointer transition-colors"
                                >
                                    <FileText className="w-4 h-4" />
                                    Contrato
                                </button>
                                <button
                                    onClick={() => handleDownloadFicha(a)}
                                    disabled={fichaId === a.id}
                                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-bold text-green-700 hover:bg-green-50 disabled:opacity-60 cursor-pointer transition-colors"
                                >
                                    {fichaId === a.id ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                        <FileSpreadsheet className="w-4 h-4" />
                                    )}
                                    Plantilla
                                </button>
                                {a.aprobado && (
                                    <button
                                        onClick={() => {
                                            setMenuOpen(null)
                                            setCertificado(a)
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-bold text-[#4d0706] hover:bg-[#4d0706]/5 cursor-pointer transition-colors"
                                    >
                                        <Award className="w-4 h-4" />
                                        Certificado
                                    </button>
                                )}
                                <button
                                    onClick={() => {
                                        setMenuOpen(null)
                                        setEditing(a)
                                    }}
                                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-bold text-gray-600 hover:bg-gray-100 cursor-pointer transition-colors"
                                >
                                    <Pencil className="w-4 h-4" />
                                    Editar
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        )
    }

    return (
        <div className="space-y-5">
            <div className="bg-white border border-gray-200 rounded-2xl shadow-[0_1px_3px_rgba(77,7,6,0.06)] overflow-hidden">
                <div className="flex divide-x divide-gray-100">
                    {statItems.map((item) => {
                        const Icon = item.icon
                        const isOpen = expandedStat === item.id
                        return (
                            <button
                                key={item.id}
                                onClick={() => setExpandedStat((prev) => (prev === item.id ? null : item.id))}
                                aria-expanded={isOpen}
                                title={isOpen ? "Contraer" : "Detalles"}
                                className={`flex-1 flex flex-col items-center justify-center gap-1 sm:gap-1.5 py-2.5 sm:py-3 px-1 sm:px-2 min-w-0 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4d0706]/30 ${
                                    isOpen ? "bg-[#4d0706]/[0.04]" : "hover:bg-gray-50"
                                }`}
                            >
                                <div className={`w-6 h-6 sm:w-7 sm:h-7 rounded-md flex items-center justify-center shrink-0 ${item.boxClass}`}>
                                    <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                </div>
                                <p className="text-[10px] sm:text-xs font-bold text-gray-500 leading-none whitespace-nowrap">
                                    {item.label}
                                </p>
                                <p className="text-base sm:text-xl font-black text-gray-900 leading-none">{item.value}</p>
                            </button>
                        )
                    })}
                </div>
                <AnimatePresence initial={false}>
                    {expandedStat && (
                        <motion.div
                            key={expandedStat}
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.25, ease: "easeInOut" }}
                            className="overflow-hidden border-t border-gray-100"
                        >
                            <div className="p-4 sm:p-5">{renderStatDetail(expandedStat)}</div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="flex flex-col sm:flex-row gap-3 w-full xl:w-auto">
                    <div className="relative w-full sm:w-72 lg:w-80">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Buscar por apellido, nombre, DNI, CUIL o carrera..."
                            className="w-full h-12 pl-11 pr-4 rounded-xl border border-gray-200 bg-white text-sm font-medium focus:outline-none focus:ring-4 focus:ring-[#4d0706]/5 focus:border-[#4d0706]"
                        />
                    </div>

                    <div className="relative w-full sm:w-72">
                        <GraduationCap className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                        <select
                            value={careerFilter}
                            onChange={(e) => setCareerFilter(e.target.value)}
                            aria-label="Filtrar por carrera o curso"
                            className="w-full h-12 pl-11 pr-10 rounded-xl border border-gray-200 bg-white text-sm font-medium focus:outline-none focus:ring-4 focus:ring-[#4d0706]/5 focus:border-[#4d0706] appearance-none cursor-pointer"
                        >
                            <option value="">Todas las carreras y cursos</option>
                            {careerOptions.map((titulo) => (
                                <option key={titulo} value={titulo}>
                                    {titulo}
                                </option>
                            ))}
                            {(unassigned > 0 || careerFilter === SIN_ASIGNAR) && <option value={SIN_ASIGNAR}>Sin asignar</option>}
                        </select>
                        <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                    </div>
                </div>

                <div className="flex flex-row gap-2">
                    <button
                        onClick={handleDownloadExcel}
                        disabled={exporting || loading || total === 0}
                        title={
                            total === 0
                                ? "No hay inscripciones para exportar con estos filtros"
                                : `Descargar en Excel los ${total} inscriptos que coinciden con los filtros`
                        }
                        className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                        {exporting ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <FileSpreadsheet className="w-4 h-4" />
                        )}
                        {exporting ? "Generando..." : `Descargar Excel (${total})`}
                    </button>
                    <button
                        onClick={load}
                        title="Actualizar"
                        aria-label="Actualizar"
                        className="flex items-center justify-center gap-2 px-4 sm:px-5 py-3 rounded-xl text-sm font-bold text-[#4d0706] bg-[#4d0706]/5 hover:bg-[#4d0706]/10 cursor-pointer"
                    >
                        <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
                        <span className="hidden sm:inline">Actualizar</span>
                    </button>
                </div>
            </div>

            {error && <p className="text-sm text-red-600 font-medium bg-red-50 border border-red-200 rounded-xl px-4 py-3">{error}</p>}

            {loading ? (
                <div className="flex items-center justify-center py-20 text-gray-400">
                    <Loader2 className="w-6 h-6 animate-spin" />
                </div>
            ) : total === 0 ? (
                <div className="bg-gray-50 border border-dashed border-gray-200 rounded-2xl p-14 text-center">
                    <Users className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                    <p className="text-sm font-bold text-gray-500">
                        {totalAll === 0 ? "Todavía no hay inscripciones." : "No se encontraron resultados."}
                    </p>
                </div>
            ) : (
                <>
                    <div className="divide-y divide-gray-100">{alumnos.map(renderRow)}</div>
                    {totalPages > 1 && (
                        <div className="flex items-center justify-between gap-3 pt-2">
                            <p className="text-xs font-bold text-gray-500">
                                {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} de {total}
                            </p>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                                    disabled={page <= 1}
                                    aria-label="Página anterior"
                                    className="w-10 h-10 grid place-items-center rounded-xl text-[#4d0706] bg-[#4d0706]/5 hover:bg-[#4d0706]/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                </button>
                                <span className="text-xs font-black text-gray-700 min-w-[4.5rem] text-center">
                                    {page} / {totalPages}
                                </span>
                                <button
                                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                    disabled={page >= totalPages}
                                    aria-label="Página siguiente"
                                    className="w-10 h-10 grid place-items-center rounded-xl text-[#4d0706] bg-[#4d0706]/5 hover:bg-[#4d0706]/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    )}
                </>
            )}

            {detailAlumno && (
                <div
                    className="fixed inset-0 z-[100] overflow-hidden bg-white"
                >
                    <div className="flex h-full">
                    <div
                        className="w-full h-full bg-white flex flex-col overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                    <div className="shrink-0 bg-[#4d0706] text-white shadow-lg shadow-[#4d0706]/20">
                        <div className="flex items-center gap-3 px-4 sm:px-6 py-1.5">
                            <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-sm font-black text-[#ffcc00] shrink-0">
                                {`${(detailAlumno.nombre || "").charAt(0)}${(detailAlumno.apellido || "").charAt(0)}`.toUpperCase() || "?"}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-black uppercase tracking-widest text-white/60">Ficha del inscripto</p>
                                <p className="text-sm sm:text-base font-black leading-tight truncate">
                                    {detailAlumno.apellido}, {detailAlumno.nombre}
                                </p>
                            </div>
                            <button
                                onClick={() => setDetailAlumno(null)}
                                title="Cerrar"
                                className="p-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20 cursor-pointer transition-colors shrink-0"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 pt-4 pb-4">
                        <div className="px-1 pb-2 flex flex-col sm:flex-row sm:items-center gap-4">
                            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#4d0706] text-[#ffcc00] flex items-center justify-center text-lg font-black shrink-0">
                                {`${(detailAlumno.nombre || "").charAt(0)}${(detailAlumno.apellido || "").charAt(0)}`.toUpperCase() || "?"}
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-lg font-black text-gray-900 leading-tight">
                                        {detailAlumno.apellido}, {detailAlumno.nombre}
                                    </p>
                                    {detailAlumno.courseTitle ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-black text-[#4d0706] bg-[#4d0706]/5">
                                            <GraduationCap className="w-3 h-3 shrink-0" />
                                            <span className="truncate">{detailAlumno.courseTitle}</span>
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-black text-amber-700 bg-amber-50">
                                            Sin asignar
                                        </span>
                                    )}
                                </div>
                                <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-medium text-gray-500">
                                    <span className="inline-flex items-center gap-1.5">
                                        <CalendarDays className="w-3.5 h-3.5 text-gray-400" />
                                        Inscripto el {formatDate(detailAlumno.createdAt) || "—"}
                                    </span>
                                    <span className="inline-flex items-center gap-1.5">
                                        <Phone className="w-3.5 h-3.5 text-gray-400" />
                                        {detailAlumno.celular || "Sin celular"}
                                    </span>
                                    <span className="inline-flex items-center gap-1.5">
                                        <Mail className="w-3.5 h-3.5 text-gray-400" />
                                        {detailAlumno.email || "Sin email"}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="mt-6 px-1 space-y-8">
                            <div>
                                <h4 className="inline-block px-3 py-1 rounded-lg bg-[#ffcc00] text-[#4d0706] text-xs font-black uppercase tracking-wide leading-tight mb-5">Datos personales</h4>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-8 gap-y-6">
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Tipo documento</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.c_documento}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Número documento</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.numeroDocumento}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">CUIL</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.cuil}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Fecha de nacimiento</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">
                                            {detailAlumno.fechaNacimiento ? formatDate(detailAlumno.fechaNacimiento) : "—"}
                                        </p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Sexo</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{sexoLabel(detailAlumno.c_sexo)}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Edad</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">
                                            {detailAlumno.fechaNacimiento ? `${calcAge(detailAlumno.fechaNacimiento)} años` : "—"}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="pt-8 border-t-2 border-[#4d0706]/15">
                                <h4 className="inline-block px-3 py-1 rounded-lg bg-[#ffcc00] text-[#4d0706] text-xs font-black uppercase tracking-wide leading-tight mb-5">Lugar de nacimiento</h4>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-8 gap-y-6">
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">País</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.c_pais_nacimiento || "—"}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Provincia</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.c_provincia_nacimiento || "—"}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Lugar/Localidad</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.lugar_nacimiento || "—"}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Nacionalidad</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.c_nacionalidad || "—"}</p>
                                    </div>
                                </div>
                            </div>

                            <div className="pt-8 border-t-2 border-[#4d0706]/15">
                                <h4 className="inline-block px-3 py-1 rounded-lg bg-[#ffcc00] text-[#4d0706] text-xs font-black uppercase tracking-wide leading-tight mb-5">Contacto completo</h4>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-8 gap-y-6">
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Celular particular</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.celular || "—"}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Celular urgencia</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.celularUrgencia || "—"}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Email</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.email || "—"}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Domicilio</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.domicilio || "—"}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Departamento</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.departamento || "—"}</p>
                                    </div>
                                </div>
                            </div>

                            <div className="pt-8 border-t-2 border-[#4d0706]/15">
                                <h4 className="inline-block px-3 py-1 rounded-lg bg-[#ffcc00] text-[#4d0706] text-xs font-black uppercase tracking-wide leading-tight mb-5">Datos complementarios y documentación</h4>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-8 gap-y-6">
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Año / División</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.anioDivision || "—"}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Discapacidad</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.c_discapacidad || "—"}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">N° CUD</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.cud || "—"}</p>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Pueblo indígena</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.c_pueblo_indigena || "—"}</p>
                                    </div>
                                    <div className="col-span-2 sm:col-span-2 min-w-0">
                                        <p className="text-xs font-medium text-gray-500">Problemática integrado</p>
                                        <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words">{detailAlumno.problematicaIntegrado || "—"}</p>
                                    </div>
                                    {extrasConEtiqueta(formOptions.campos, detailAlumno.extras).map((e) => (
                                        <div key={e.id} className="min-w-0">
                                            <p className="text-xs font-medium text-gray-500">{e.label}</p>
                                            <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words whitespace-pre-wrap">{e.value}</p>
                                        </div>
                                    ))}
                                </div>

                                {detailAlumno.fichaMedica && Object.keys(detailAlumno.fichaMedica).length > 0 && (
                                    <div className="mt-8 pt-8 border-t-2 border-[#4d0706]/15">
                                        <p className="inline-block px-3 py-1 rounded-lg bg-[#ffcc00] text-[#4d0706] text-xs font-black uppercase tracking-wide leading-tight mb-5">Ficha médica (DDJJ)</p>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-8 gap-y-5">
                                            {PREGUNTAS_FICHA.filter((p) => detailAlumno.fichaMedica?.[p.id]).map((p) => (
                                                <div key={p.id} className="min-w-0">
                                                    <p className="text-xs font-medium text-gray-500">{ETIQUETAS_CORTAS[p.id] ?? p.id}</p>
                                                    <p className="text-[15px] font-semibold text-gray-900 mt-1 leading-snug break-words whitespace-pre-wrap">{textoRespuesta(p.id, detailAlumno.fichaMedica?.[p.id])}</p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <div className="mt-8 pt-8 border-t-2 border-[#4d0706]/15 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500 mb-2">Foto DNI</p>
                                        {detailAlumno.fotoDni ? (
                                            <Adjunto key={detailAlumno.id + "-fotoDni"} src={detailAlumno.fotoDni} alt="Foto DNI" onExpired={load} />
                                        ) : (
                                            <p className="text-xs font-medium text-gray-400">Sin foto de DNI</p>
                                        )}
                                    </div>

                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500 mb-2">Foto Certificado</p>
                                        {detailAlumno.fotoCertificado ? (
                                            <Adjunto key={detailAlumno.id + "-fotoCertificado"} src={detailAlumno.fotoCertificado} alt="Foto Certificado" onExpired={load} />
                                        ) : (
                                            <p className="text-xs font-medium text-gray-400">Sin foto de certificado</p>
                                        )}
                                    </div>

                                    <div className="min-w-0">
                                        <p className="text-xs font-medium text-gray-500 mb-2">Foto CUIL</p>
                                        {detailAlumno.fotoCuil ? (
                                            <Adjunto key={detailAlumno.id + "-fotoCuil"} src={detailAlumno.fotoCuil} alt="Foto CUIL" onExpired={load} />
                                        ) : (
                                            <p className="text-xs font-medium text-gray-400">Sin foto de CUIL</p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="shrink-0 bg-white border-t border-gray-100 px-4 sm:px-6 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex flex-wrap items-center justify-center gap-2">
                            <button
                                onClick={() => handleDownloadContrato(detailAlumno)}
                                disabled={downloadingId === detailAlumno.id}
                                className="flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-[#4d0706] hover:bg-[#300404] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer transition-colors"
                            >
                                {downloadingId === detailAlumno.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                    <FileText className="w-3.5 h-3.5" />
                                )}
                                {downloadingId === detailAlumno.id ? "Generando..." : "Contrato"}
                            </button>
                            <button
                                onClick={() => handleDownloadFicha(detailAlumno)}
                                disabled={fichaId === detailAlumno.id}
                                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold text-green-700 bg-green-50 hover:bg-green-100 disabled:opacity-60 cursor-pointer transition-colors"
                            >
                                {fichaId === detailAlumno.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                    <FileSpreadsheet className="w-3.5 h-3.5" />
                                )}
                                Plantilla
                            </button>
                            <button
                                onClick={() => {
                                    const a = detailAlumno
                                    setDetailAlumno(null)
                                    setEditing(a)
                                }}
                                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 cursor-pointer transition-colors"
                            >
                                <Pencil className="w-3.5 h-3.5" />
                                Editar
                            </button>
                            <button
                                onClick={() => {
                                    const a = detailAlumno
                                    setDetailAlumno(null)
                                    setConfirmDelete(a)
                                }}
                                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 cursor-pointer transition-colors"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                                Eliminar
                            </button>
                        </div>
                    </div>
                </div>
            </div>
            )}

            {editing && (
                <AlumnoEditModal
                    token={token}
                    alumno={editing}
                    onClose={() => setEditing(null)}
                    onSaved={(updated) => setAlumnos((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))}
                />
            )}

            {certificado && (
                <CertificadoModal
                    alumno={certificado}
                    curso={certificado.careerId ? config[certificado.careerId] : undefined}
                    onClose={() => setCertificado(null)}
                />
            )}

            {confirmDelete && (
                <div className="fixed inset-0 z-[100] overflow-hidden bg-black/50" onClick={() => setConfirmDelete(null)}>
                    <div className="flex h-full items-center justify-center p-4">
                        <div className="bg-white rounded-3xl shadow-2xl p-6 w-full max-w-md max-h-full overflow-y-auto my-auto" onClick={(e) => e.stopPropagation()}>
                        <h3 className="text-lg font-black text-gray-900">¿Eliminar inscripción?</h3>
                        <p className="text-sm text-gray-500 font-medium mt-2">
                            Se eliminará el registro de <strong>{confirmDelete.apellido}, {confirmDelete.nombre}</strong>. Esta acción no se puede deshacer.
                        </p>
                        <div className="flex items-center justify-end gap-3 mt-6">
                            <button onClick={() => setConfirmDelete(null)} className="px-5 py-3 rounded-xl text-sm font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 cursor-pointer">
                                Cancelar
                            </button>
                            <button onClick={handleDelete} className="px-6 py-3 rounded-xl text-sm font-black text-white bg-red-600 hover:bg-red-700 cursor-pointer">
                                Eliminar
                            </button>
                        </div>
                    </div>
                    </div>
                </div>
            )}
        </div>
    )
}