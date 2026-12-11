import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Award, CalendarDays, Check, Eye, ZoomIn, ZoomOut, ChevronDown, ChevronLeft, ChevronRight, FileText, FileSpreadsheet, Mail, MoreVertical, Pencil, Phone, Plus, Trash2, RotateCw, Loader2, Users, Search, GraduationCap, SlidersHorizontal, X } from "lucide-react"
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
    const [certificado, setCertificado] = useState<Alumno[] | null>(null)
    const [buscandoAprobados, setBuscandoAprobados] = useState(false)
    const [filtrosOpen, setFiltrosOpen] = useState(false)
    const [accionesOpen, setAccionesOpen] = useState(false)
    /** Lo que el admin eligió filtrar ("carrera" o "curso"); null = se deduce del filtro actual. */
    const [tipoElegido, setTipoElegido] = useState<"carrera" | "curso" | null>(null)

    const { config, formOptions } = useSiteConfig()

    useEffect(() => {
        if (!menuOpen) return
        const onClick = (e: MouseEvent) => {
            const target = e.target as HTMLElement | null
            if (!target?.closest(`[data-acciones="${menuOpen}"]`)) setMenuOpen(null)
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

    /** Recarga en segundo plano: los datos se reemplazan sin mostrar el spinner. */
    const silenciosoRef = useRef(false)
    const load = useCallback(() => {
        silenciosoRef.current = true
        setReloadKey((k) => k + 1)
    }, [])

    /* Actualización automática: cada 30 s mientras la pestaña está visible y al volver a ella. */
    useEffect(() => {
        const refrescar = () => {
            if (document.visibilityState === "visible") load()
        }
        const id = setInterval(refrescar, 30_000)
        document.addEventListener("visibilitychange", refrescar)
        window.addEventListener("focus", refrescar)
        return () => {
            clearInterval(id)
            document.removeEventListener("visibilitychange", refrescar)
            window.removeEventListener("focus", refrescar)
        }
    }, [load])

    useEffect(() => {
        let cancelled = false
        const silencioso = silenciosoRef.current
        silenciosoRef.current = false
        if (!silencioso) {
            setLoading(true)
            setError("")
        }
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
                if (cancelled || silencioso) return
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
        /* Categoría de cada título según la config; los que no están ahí (viejos) van a "Otros". */
        const categoria = new Map<string, "carrera" | "presencial" | "virtual">()
        Object.entries(config).forEach(([id, c]) => {
            const title = (c?.title || "").trim()
            if (!title) return
            const cat = c.category || (id.startsWith("tec-") ? "carrera" : "curso-presencial")
            categoria.set(title, cat === "carrera" ? "carrera" : cat === "curso-virtual" ? "virtual" : "presencial")
        })
        const titulos = new Set<string>()
        activeIds(config).forEach((id) => {
            const title = (config[id]?.title || "").trim()
            if (title) titulos.add(title)
        })
        careerTitles.forEach((title) => titulos.add(title))
        const orden = (lista: string[]) => lista.sort((a, b) => a.localeCompare(b, "es"))
        const todos = [...titulos]
        return {
            carreras: orden(todos.filter((t) => categoria.get(t) === "carrera")),
            presenciales: orden(todos.filter((t) => categoria.get(t) === "presencial")),
            virtuales: orden(todos.filter((t) => categoria.get(t) === "virtual")),
            otros: orden(todos.filter((t) => !categoria.has(t))),
        }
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

    /** Con una carrera/curso elegido, junta a todos sus aprobados para bajar los diplomas. */
    const puedeDiplomas = !!careerFilter && careerFilter !== SIN_ASIGNAR
    const handleDiplomas = async () => {
        if (!puedeDiplomas || buscandoAprobados) return
        setBuscandoAprobados(true)
        setError("")
        try {
            const { inscripciones } = await api.listInscripciones(token)
            const aprobados = inscripciones
                .filter((a) => a.aprobado === true && (a.courseTitle ?? "").trim() === careerFilter)
                .sort((a, b) => `${a.apellido} ${a.nombre}`.localeCompare(`${b.apellido} ${b.nombre}`, "es"))
            if (!aprobados.length) setError(`No hay alumnos marcados como aprobados en "${careerFilter}".`)
            else setCertificado(aprobados)
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudieron cargar los aprobados")
        } finally {
            setBuscandoAprobados(false)
        }
    }

    const filtrosActivos = careerFilter ? 1 : 0

    const filtroEsCarrera = careerFilter === SIN_ASIGNAR || careerOptions.carreras.includes(careerFilter)
    const tipoFiltro = tipoElegido ?? (careerFilter && !filtroEsCarrera ? "curso" : "carrera")

    /** Cambiar entre Carrera y Curso quita el filtro del otro tipo (cada inscripción tiene uno solo). */
    const elegirTipo = (tipo: "carrera" | "curso") => {
        setTipoElegido(tipo)
        if (careerFilter && (tipo === "carrera") !== filtroEsCarrera) setCareerFilter("")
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
        const menuItem = "w-full flex items-center gap-2.5 px-3 min-h-10 rounded-lg text-sm sm:text-xs font-bold text-left cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-wait"
        const chip = "inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-bold cursor-pointer transition-colors disabled:cursor-wait disabled:opacity-60"

        return (
            <li key={a.id} className="relative bg-white border border-gray-200/80 rounded-xl sm:rounded-none sm:border-0 sm:bg-transparent">
                <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-4 sm:px-5 sm:py-3.5">
                    {/* Línea 1: avatar + nombre completo (+ menú en mobile) */}
                    <div className="flex items-start gap-3 min-w-0 sm:flex-1 sm:items-center">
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
                            aria-label={`Ver inscripción de ${a.apellido}, ${a.nombre}`}
                            className="flex items-start sm:items-center gap-3 flex-1 min-w-0 cursor-pointer rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4d0706]/40"
                        >
                            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full shrink-0 grid place-items-center text-xs font-black text-[#4d0706] bg-[#4d0706]/[0.06]">
                                {initial || "?"}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-[15px] sm:text-sm font-bold text-gray-900 leading-snug break-words">
                                    {a.apellido}, {a.nombre}
                                </p>
                                {/* Línea 2: DNI y fecha */}
                                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] sm:text-xs font-medium text-gray-500 leading-snug">
                                    <span className="tabular-nums">
                                        {a.c_documento || "DNI"} {a.numeroDocumento}
                                    </span>
                                    <span aria-hidden className="text-gray-300">·</span>
                                    <span className="tabular-nums" title="Fecha de inscripción">
                                        {formatDate(a.createdAt) || "Sin fecha"}
                                    </span>
                                </p>
                                <p className={`mt-0.5 flex items-center gap-1 text-xs font-semibold leading-snug min-w-0 ${a.courseTitle ? "text-[#4d0706]/80" : "text-amber-700"}`}>
                                    <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">{a.courseTitle || "Sin asignar"}</span>
                                </p>
                            </div>
                        </div>
                        <div className="sm:hidden -mr-1 -mt-1">{renderMenu(a, isMenuOpen)}</div>
                    </div>

                    {/* Línea 3: estados */}
                    <div className="flex flex-wrap items-center gap-1.5 pl-12 sm:pl-0 sm:shrink-0">
                        <button
                            type="button"
                            onClick={() => void toggleMarca(a, "inscripto")}
                            disabled={guardandoMarca.has(`${a.id}:inscripto`)}
                            aria-pressed={a.inscripto === true}
                            title={a.inscripto ? "Inscripción confirmada. Tocá para desmarcar." : "Marcar como inscripto (pagó)"}
                            className={`${chip} ${a.inscripto ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100" : "bg-gray-50 text-gray-500 ring-1 ring-inset ring-gray-200 hover:bg-gray-100"}`}
                        >
                            {a.inscripto ? <Check className="w-3 h-3" /> : <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />}
                            {a.inscripto ? "Inscripto" : "Pago pendiente"}
                        </button>
                        <button
                            type="button"
                            onClick={() => void toggleMarca(a, "aprobado")}
                            disabled={guardandoMarca.has(`${a.id}:aprobado`)}
                            aria-pressed={a.aprobado === true}
                            title={a.aprobado ? "Aprobó el curso. Tocá para desmarcar." : "Marcar como aprobado (habilita el certificado)"}
                            className={`${chip} ${a.aprobado ? "bg-[#4d0706]/[0.06] text-[#4d0706] ring-1 ring-inset ring-[#4d0706]/20 hover:bg-[#4d0706]/10" : "bg-gray-50 text-gray-500 ring-1 ring-inset ring-gray-200 hover:bg-gray-100"}`}
                        >
                            {a.aprobado ? <Award className="w-3 h-3" /> : <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />}
                            {a.aprobado ? "Aprobado" : "Sin aprobar"}
                        </button>
                        <div className="hidden sm:block ml-1">{renderMenu(a, isMenuOpen)}</div>
                    </div>
                </div>
            </li>
        )

        function renderMenu(a: Alumno, isOpen: boolean) {
            return (
                <div data-acciones={a.id} className="relative">
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation()
                            setMenuOpen(isOpen ? null : a.id)
                        }}
                        title="Acciones"
                        aria-label={`Acciones para ${a.apellido}, ${a.nombre}`}
                        aria-haspopup="menu"
                        aria-expanded={isOpen}
                        className={`w-10 h-10 grid place-items-center rounded-lg cursor-pointer transition-colors ${isOpen ? "bg-gray-100 text-[#4d0706]" : "text-gray-500 hover:bg-gray-100 hover:text-[#4d0706]"}`}
                    >
                        <MoreVertical className="w-4 h-4" />
                    </button>

                    {isOpen && (
                        <div role="menu" className="absolute right-0 top-full mt-1 z-30 w-56 bg-white border border-gray-200 rounded-xl shadow-lg shadow-gray-900/5 p-1.5">
                            <button role="menuitem" onClick={() => { setMenuOpen(null); setDetailAlumno(a) }} className={`${menuItem} text-gray-800 hover:bg-gray-100`}>
                                <Eye className="w-4 h-4 text-gray-500" />
                                Ver inscripción
                            </button>
                            <button role="menuitem" onClick={() => { setMenuOpen(null); setEditing(a) }} className={`${menuItem} text-gray-800 hover:bg-gray-100`}>
                                <Pencil className="w-4 h-4 text-gray-500" />
                                Editar
                            </button>

                            <div className="my-1 border-t border-gray-100" />
                            <p className="px-3 pt-1 pb-0.5 text-[10px] font-black uppercase tracking-wider text-gray-400">Cambiar estado</p>
                            <button
                                role="menuitemcheckbox"
                                aria-checked={a.inscripto === true}
                                onClick={() => { setMenuOpen(null); void toggleMarca(a, "inscripto") }}
                                disabled={guardandoMarca.has(`${a.id}:inscripto`)}
                                className={`${menuItem} text-gray-800 hover:bg-gray-100`}
                            >
                                <Check className={`w-4 h-4 ${a.inscripto ? "text-emerald-600" : "text-gray-300"}`} />
                                {a.inscripto ? "Desmarcar inscripto" : "Marcar inscripto"}
                            </button>
                            <button
                                role="menuitemcheckbox"
                                aria-checked={a.aprobado === true}
                                onClick={() => { setMenuOpen(null); void toggleMarca(a, "aprobado") }}
                                disabled={guardandoMarca.has(`${a.id}:aprobado`)}
                                className={`${menuItem} text-gray-800 hover:bg-gray-100`}
                            >
                                <Award className={`w-4 h-4 ${a.aprobado ? "text-[#4d0706]" : "text-gray-300"}`} />
                                {a.aprobado ? "Desmarcar aprobado" : "Marcar aprobado"}
                            </button>

                            <div className="my-1 border-t border-gray-100" />
                            <button
                                role="menuitem"
                                onClick={() => { setMenuOpen(null); handleDownloadContrato(a) }}
                                disabled={downloadingId === a.id}
                                className={`${menuItem} text-gray-800 hover:bg-gray-100`}
                            >
                                {downloadingId === a.id ? <Loader2 className="w-4 h-4 animate-spin text-gray-500" /> : <FileText className="w-4 h-4 text-gray-500" />}
                                Contrato
                            </button>
                            <button
                                role="menuitem"
                                onClick={() => handleDownloadFicha(a)}
                                disabled={fichaId === a.id}
                                className={`${menuItem} text-gray-800 hover:bg-gray-100`}
                            >
                                {fichaId === a.id ? <Loader2 className="w-4 h-4 animate-spin text-gray-500" /> : <FileSpreadsheet className="w-4 h-4 text-gray-500" />}
                                Plantilla
                            </button>
                            {a.aprobado && (
                                <button role="menuitem" onClick={() => { setMenuOpen(null); setCertificado([a]) }} className={`${menuItem} text-gray-800 hover:bg-gray-100`}>
                                    <Award className="w-4 h-4 text-gray-500" />
                                    Certificado
                                </button>
                            )}

                            <div className="my-1 border-t border-gray-100" />
                            <button role="menuitem" onClick={() => { setMenuOpen(null); setConfirmDelete(a) }} className={`${menuItem} text-red-600 hover:bg-red-50`}>
                                <Trash2 className="w-4 h-4" />
                                Eliminar
                            </button>
                        </div>
                    )}
                </div>
            )
        }
    }

    /** Excel y Diplomas: acciones secundarias (compactas en mobile). */
    const renderSecundarias = () => (
        <>
            <button
                onClick={handleDownloadExcel}
                disabled={exporting || loading || total === 0}
                title={
                    total === 0
                        ? "No hay inscripciones para exportar con estos filtros"
                        : `Descargar en Excel los ${total} inscriptos que coinciden con los filtros`
                }
                className="h-9 sm:h-11 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 rounded-lg sm:rounded-xl border border-emerald-100 bg-emerald-50/60 text-xs sm:text-sm font-bold text-emerald-700 whitespace-nowrap hover:bg-emerald-50 hover:border-emerald-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
                {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
                Excel
            </button>
            <button
                onClick={handleDiplomas}
                disabled={!puedeDiplomas || buscandoAprobados}
                title={
                    puedeDiplomas
                        ? `Descargar los diplomas de todos los aprobados de ${careerFilter}`
                        : "Elegí una carrera o curso en Filtros para descargar los diplomas de sus aprobados"
                }
                className="h-9 sm:h-11 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 rounded-lg sm:rounded-xl border border-[#4d0706]/15 bg-[#4d0706]/5 text-xs sm:text-sm font-bold text-[#4d0706] whitespace-nowrap hover:bg-[#4d0706]/10 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
                {buscandoAprobados ? <Loader2 className="w-4 h-4 animate-spin" /> : <Award className="w-4 h-4" />}
                Diplomas
            </button>
        </>
    )

    return (
        <div className="space-y-3 sm:space-y-5 pb-16 sm:pb-0">
            <div className="bg-white border border-gray-200 rounded-xl sm:rounded-2xl overflow-hidden">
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
                                className={`flex-1 min-w-0 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2.5 py-2 sm:py-3 px-1.5 sm:px-3 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4d0706]/30 ${isOpen ? "bg-[#4d0706]/[0.04]" : "hover:bg-gray-50"}`}
                            >
                                <div className={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center shrink-0 ${item.boxClass}`}>
                                    <Icon className="w-4 h-4" />
                                </div>
                                <p className="order-2 sm:order-none text-[11px] sm:text-xs font-semibold text-gray-500 leading-tight truncate max-w-full">{item.label}</p>
                                <p className="order-1 sm:order-none text-lg sm:text-xl font-black text-gray-900 leading-none tabular-nums">{item.value}</p>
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
                            <div className="p-3.5 sm:p-5">{renderStatDetail(expandedStat)}</div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            <div className="space-y-2">
                <div className="flex gap-2">
                    <div className="relative flex-1 min-w-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Nombre, DNI o CUIL"
                            aria-label="Buscar inscriptos"
                            className="w-full h-11 pl-10 pr-10 rounded-xl bg-white border border-gray-200 text-base sm:text-sm font-medium text-gray-900 placeholder:text-gray-400 transition-colors hover:border-gray-300 focus:border-[#4d0706]/30 focus:outline-none focus:ring-4 focus:ring-[#4d0706]/5 [&::-webkit-search-cancel-button]:appearance-none"
                        />
                        {search && (
                            <button
                                type="button"
                                onClick={() => setSearch("")}
                                aria-label="Borrar búsqueda"
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 grid place-items-center rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={() => setFiltrosOpen((v) => !v)}
                        aria-expanded={filtrosOpen}
                        aria-controls="panel-filtros"
                        aria-label="Filtros"
                        className={`relative shrink-0 h-11 w-11 sm:w-auto inline-flex items-center justify-center gap-2 sm:px-4 rounded-xl border text-sm font-bold whitespace-nowrap cursor-pointer transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-[#4d0706]/10 ${
                            filtrosActivos || filtrosOpen
                                ? "border-[#4d0706]/25 bg-[#4d0706]/[0.04] text-[#4d0706]"
                                : "border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50"
                        }`}
                    >
                        <SlidersHorizontal className="w-4 h-4" />
                        <span className="hidden sm:inline">Filtros</span>
                        {filtrosActivos > 0 && (
                            <span className="absolute -top-1.5 -right-1.5 sm:static min-w-5 h-5 px-1.5 grid place-items-center rounded-full bg-[#4d0706] text-white text-[11px] font-black leading-none">
                                {filtrosActivos}
                            </span>
                        )}
                        <ChevronDown className={`hidden sm:block w-4 h-4 transition-transform ${filtrosOpen ? "rotate-180" : ""}`} />
                    </button>

                    <div className="hidden sm:flex gap-2 shrink-0">{renderSecundarias()}</div>
                </div>

                <AnimatePresence initial={false}>
                    {filtrosOpen && (
                        <motion.div
                            id="panel-filtros"
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2, ease: "easeInOut" }}
                            className="overflow-hidden"
                        >
                            <div className="bg-white border border-gray-200 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
                                <div role="radiogroup" aria-label="Filtrar por" className="grid grid-cols-2 p-0.5 rounded-lg bg-gray-100 shrink-0 sm:w-48">
                                    {(["carrera", "curso"] as const).map((tipo) => (
                                        <button
                                            key={tipo}
                                            type="button"
                                            role="radio"
                                            aria-checked={tipoFiltro === tipo}
                                            onClick={() => elegirTipo(tipo)}
                                            className={`h-9 px-3 rounded-md text-sm font-bold transition-colors cursor-pointer ${
                                                tipoFiltro === tipo ? "bg-white text-[#4d0706] shadow-sm" : "text-gray-500 hover:text-gray-800"
                                            }`}
                                        >
                                            {tipo === "carrera" ? "Carrera" : "Curso"}
                                        </button>
                                    ))}
                                </div>

                                <div className="relative min-w-0 w-full sm:w-auto sm:max-w-md">
                                <select
                                    value={careerFilter && (tipoFiltro === "carrera") === filtroEsCarrera ? careerFilter : ""}
                                    onChange={(e) => setCareerFilter(e.target.value)}
                                    aria-label={tipoFiltro === "carrera" ? "Elegir carrera" : "Elegir curso"}
                                    className={`w-full sm:w-auto sm:min-w-[16rem] max-w-full h-10 pl-3 pr-9 rounded-lg border text-base sm:text-sm font-semibold truncate appearance-none cursor-pointer transition-colors focus:outline-none focus:ring-4 focus:ring-[#4d0706]/5 ${
                                        careerFilter
                                            ? "bg-[#4d0706]/[0.04] border-[#4d0706]/20 text-[#4d0706]"
                                            : "bg-white border-gray-200 text-gray-600 hover:border-gray-300"
                                    }`}
                                >
                                    {tipoFiltro === "carrera" ? (
                                        <>
                                            <option value="">Todas las carreras</option>
                                            {careerOptions.carreras.map((titulo) => (
                                                <option key={titulo} value={titulo}>
                                                    {titulo}
                                                </option>
                                            ))}
                                            {(unassigned > 0 || careerFilter === SIN_ASIGNAR) && <option value={SIN_ASIGNAR}>Sin asignar</option>}
                                        </>
                                    ) : (
                                        <>
                                            <option value="">Todos los cursos</option>
                                                {careerOptions.presenciales.length > 0 && (
                                                    <optgroup label="Presenciales">
                                                        {careerOptions.presenciales.map((titulo) => (
                                                            <option key={titulo} value={titulo}>
                                                                {titulo}
                                                            </option>
                                                        ))}
                                                    </optgroup>
                                                )}
                                                {careerOptions.virtuales.length > 0 && (
                                                    <optgroup label="Virtuales">
                                                        {careerOptions.virtuales.map((titulo) => (
                                                            <option key={titulo} value={titulo}>
                                                                {titulo}
                                                            </option>
                                                        ))}
                                                    </optgroup>
                                                )}
                                                {careerOptions.otros.length > 0 && (
                                                    <optgroup label="Otros">
                                                        {careerOptions.otros.map((titulo) => (
                                                            <option key={titulo} value={titulo}>
                                                                {titulo}
                                                            </option>
                                                        ))}
                                                    </optgroup>
                                                )}
                                        </>
                                    )}
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                            </div>

                                {filtrosActivos > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setCareerFilter("")}
                                        className="shrink-0 h-10 px-3 rounded-lg text-sm font-bold text-gray-500 hover:text-[#4d0706] hover:bg-gray-50 cursor-pointer self-end sm:self-auto"
                                    >
                                        Limpiar filtro
                                    </button>
                                )}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Mobile: filtro activo como chip para quitarlo de un toque. */}
                {careerFilter && (
                    <div className="sm:hidden">
                        <button
                            type="button"
                            onClick={() => setCareerFilter("")}
                            aria-label={`Quitar filtro ${careerLabel}`}
                            className="inline-flex items-center gap-1 max-w-full h-8 pl-2.5 pr-2 rounded-full bg-[#4d0706]/[0.06] text-[#4d0706] text-xs font-bold cursor-pointer"
                        >
                            <span className="truncate">{careerLabel}</span>
                            <X className="w-3.5 h-3.5 shrink-0" />
                        </button>
                    </div>
                )}
            </div>

            {/* Mobile: Excel y Diplomas en un botón flotante (encima de la barra inferior). */}
            <div className="sm:hidden">
                <AnimatePresence>
                    {accionesOpen && (
                        <motion.div
                            key="fab-backdrop"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.15 }}
                            onClick={() => setAccionesOpen(false)}
                            className="fixed inset-0 z-[94] bg-black/20"
                        />
                    )}
                </AnimatePresence>
                <div className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[95] flex flex-col items-end gap-2">
                    <AnimatePresence>
                        {accionesOpen && (
                            <motion.div
                                key="fab-acciones"
                                id="fab-acciones"
                                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                                transition={{ duration: 0.15 }}
                                onClick={() => setAccionesOpen(false)}
                                className="flex flex-col items-end gap-2"
                            >
                                <button
                                    type="button"
                                    onClick={handleDownloadExcel}
                                    disabled={exporting || loading || total === 0}
                                    className="h-12 inline-flex items-center gap-2.5 pl-4 pr-5 rounded-full bg-white shadow-lg shadow-black/10 text-sm font-bold text-emerald-700 disabled:text-gray-400 cursor-pointer"
                                >
                                    {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
                                    {total === 0 ? "Excel (sin resultados)" : `Excel (${total})`}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (puedeDiplomas) void handleDiplomas()
                                        else setFiltrosOpen(true)
                                    }}
                                    disabled={buscandoAprobados}
                                    className="min-h-12 inline-flex items-center gap-2.5 pl-4 pr-5 py-1.5 rounded-full bg-white shadow-lg shadow-black/10 text-left cursor-pointer"
                                >
                                    {buscandoAprobados ? (
                                        <Loader2 className="w-4 h-4 animate-spin text-[#4d0706]" />
                                    ) : (
                                        <Award className={`w-4 h-4 ${puedeDiplomas ? "text-[#4d0706]" : "text-gray-500"}`} />
                                    )}
                                    <span className="flex flex-col leading-tight">
                                        <span className={`text-sm font-bold ${puedeDiplomas ? "text-[#4d0706]" : "text-gray-700"}`}>Diplomas</span>
                                        {!puedeDiplomas && <span className="text-[11px] font-medium text-gray-500">Elegí una carrera o curso</span>}
                                    </span>
                                </button>
                            </motion.div>
                        )}
                    </AnimatePresence>
                    <button
                        type="button"
                        onClick={() => setAccionesOpen((v) => !v)}
                        aria-expanded={accionesOpen}
                        aria-controls="fab-acciones"
                        aria-label={accionesOpen ? "Cerrar acciones" : "Exportar: Excel y Diplomas"}
                        className="w-14 h-14 grid place-items-center rounded-full bg-[#4d0706] text-white shadow-lg shadow-[#4d0706]/30 cursor-pointer active:scale-95 transition-transform"
                    >
                        {exporting || buscandoAprobados ? (
                            <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                            <Plus className={`w-6 h-6 transition-transform duration-200 ${accionesOpen ? "rotate-45" : ""}`} />
                        )}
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
                    <ul className="space-y-2 sm:space-y-0 sm:bg-white sm:border sm:border-gray-200 sm:rounded-2xl sm:divide-y sm:divide-gray-100">{alumnos.map(renderRow)}</ul>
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
                    alumnos={certificado}
                    curso={certificado[0].careerId ? config[certificado[0].careerId] : undefined}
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