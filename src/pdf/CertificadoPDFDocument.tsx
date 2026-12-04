import { Document, Page, Text, View, StyleSheet, Image } from "@react-pdf/renderer"

export interface CertificadoPDFProps {
    /** URL absoluta del fondo (logos y diseño, sin textos). */
    fondo: string
    /** Fecha del encabezado, ya escrita: "San Juan 16 de noviembre de 2026". */
    lugarFecha: string
    curso: string
    /** Nombre grande: "FRONTINO ANDUJAR YANINA". */
    nombreTitulo: string
    /** Párrafo de certificación completo. */
    texto: string
    firmaCargo: string
    firmaNombre: string
}

// Medidas en puntos sobre A4 apaisado (841.9 x 595.3), tomadas del modelo.
const s = StyleSheet.create({
    page: { fontFamily: "Helvetica", color: "#000" },
    fondo: { position: "absolute", top: 0, left: 0, width: 841.9, height: 595 },
    fecha: { position: "absolute", top: 61, left: 245, fontSize: 11 },
    cursoBox: {
        position: "absolute",
        top: 174,
        left: 192,
        width: 469,
        height: 67,
        justifyContent: "center",
        alignItems: "center",
        paddingHorizontal: 14,
    },
    curso: { fontFamily: "Helvetica-Bold", textAlign: "center" },
    nombreBox: { position: "absolute", top: 280, left: 228, width: 388, alignItems: "center" },
    nombre: { fontFamily: "Helvetica-Bold", textAlign: "center" },
    texto: { position: "absolute", top: 322, left: 180, width: 482, fontSize: 11, lineHeight: 2, textAlign: "center" },
    firma: { position: "absolute", width: 200, alignItems: "center", fontSize: 11 },
    puntos: { fontSize: 11, marginBottom: 10 },
})

/** Achica el texto largo para que entre en su caja. */
function tamano(texto: string, base: number, largoCorto: number, min: number) {
    if (texto.length <= largoCorto) return base
    return Math.max(min, Math.round((base * largoCorto) / texto.length))
}

export default function CertificadoPDFDocument(p: CertificadoPDFProps) {
    return (
        <Document title={`Certificado - ${p.nombreTitulo}`}>
            <Page size="A4" orientation="landscape" style={s.page}>
                <Image src={p.fondo} style={s.fondo} />
                <Text style={s.fecha}>{p.lugarFecha}</Text>
                <View style={s.cursoBox}>
                    <Text style={[s.curso, { fontSize: tamano(p.curso, 26, 22, 14) }]}>{p.curso.toUpperCase()}</Text>
                </View>
                <View style={s.nombreBox}>
                    <Text style={[s.nombre, { fontSize: tamano(p.nombreTitulo, 24, 24, 14) }]}>{p.nombreTitulo}</Text>
                </View>
                <Text style={s.texto}>{p.texto}</Text>
                <View style={[s.firma, { top: 452, left: 162 }]}>
                    <Text style={s.puntos}>..............................................</Text>
                    <Text>{p.firmaCargo.toUpperCase()}</Text>
                    <Text style={{ marginTop: 8 }}>{p.firmaNombre.toUpperCase()}</Text>
                </View>
                <View style={[s.firma, { top: 451, left: 432 }]}>
                    <Text style={s.puntos}>..............................................</Text>
                </View>
            </Page>
        </Document>
    )
}
