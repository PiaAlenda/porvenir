import { Document, Page, Text, View, StyleSheet, Image } from "@react-pdf/renderer"
import { BLANK_LINE, MARKER_SPLIT_RE, MARKER_TOKEN_RE, getContractContent, type ContractContent, type ContractKind } from "./contractContent"
import { LOGO_OBREROS_PORVENIR, LOGO_SOCORROS_MUTUOS, FIRMA_REPRESENTANTE_LEGAL } from "./contractAssets"

export interface ContractPDFProps {
    fullName: string
    dni: string
    cuil?: string
    edad?: string
    address: string
    departamento?: string
    celular?: string
    birthDate: string
    email: string
    courseName: string
    currentDate: string
    /**
     * Valores de los demás marcadores (APELLIDO, SEXO, x_abc123...), por nombre
     * de marcador. Los que falten salen como línea en blanco.
     */
    values?: Record<string, string>
    /** Contrato a dibujar. Si falta, se usa el vigente (el subido por el admin o el de fábrica). */
    content?: ContractContent
    /** Si no viene `content`: el contrato de carreras o el de cursos. Por defecto, carreras. */
    kind?: ContractKind
}

const styles = StyleSheet.create({
    page: {
        paddingTop: 24,
        paddingBottom: 26,
        paddingHorizontal: 34,
        fontFamily: "Helvetica",
        fontSize: 8.5,
        lineHeight: 1.25,
        color: "#1f2937",
    },
    headerRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: 7,
        paddingBottom: 5,
        borderBottomWidth: 1.5,
        borderBottomColor: "#4d0706",
    },
    headerLogoLeft: {
        width: 26,
        height: 50,
        objectFit: "contain",
    },
    headerLogoRight: {
        width: 54,
        height: 36,
        objectFit: "contain",
    },
    headerCenter: {
        flex: 1,
        textAlign: "center",
        paddingHorizontal: 8,
    },
    headerSchool: {
        fontSize: 11,
        fontWeight: "bold",
        color: "#4d0706",
        textTransform: "uppercase",
        letterSpacing: 0.3,
    },
    headerAddress: {
        fontSize: 8.5,
        color: "#4b5563",
        marginTop: 2,
    },
    headerTitle: {
        fontSize: 10,
        fontWeight: "bold",
        color: "#111827",
        marginTop: 4,
        textTransform: "uppercase",
    },
    paragraph: {
        textAlign: "justify",
        marginBottom: 5,
        fontSize: 8.5,
        lineHeight: 1.28,
    },
    value: {
        fontWeight: "bold",
        color: "#000000",
    },
    fechaRow: {
        flexDirection: "row",
        justifyContent: "flex-end",
        marginTop: 2,
        marginBottom: 6,
    },
    fechaText: {
        fontSize: 8.5,
        fontWeight: "bold",
        color: "#374151",
    },
    clause: {
        marginBottom: 4.5,
    },
    clauseHeading: {
        fontSize: 8.5,
        fontWeight: "bold",
        textAlign: "justify",
        lineHeight: 1.22,
        color: "#111827",
    },
    clauseItem: {
        fontSize: 8,
        textAlign: "justify",
        lineHeight: 1.22,
        marginTop: 1,
        paddingLeft: 8,
        color: "#1f2937",
    },
    clauseBody: {
        fontSize: 8,
        textAlign: "justify",
        lineHeight: 1.22,
        marginTop: 1.5,
        color: "#1f2937",
    },
    firmasSpacer: {
        flexGrow: 1,
    },
    firmasContainer: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "flex-end",
        marginTop: 12,
        paddingTop: 4,
    },
    firmaBox: {
        width: "30%",
        alignItems: "center",
        justifyContent: "flex-end",
        minHeight: 52,
    },
    firmaImage: {
        width: 92,
        height: 40,
        objectFit: "contain",
        marginBottom: -6,
    },
    firmaLine: {
        width: "100%",
        borderBottomWidth: 1,
        borderBottomColor: "#4b5563",
        marginBottom: 4,
    },
    firmaLabel: {
        fontSize: 8.5,
        fontWeight: "bold",
        color: "#111827",
        textAlign: "center",
    },
    firmaSub: {
        fontSize: 7.5,
        color: "#6b7280",
        textAlign: "center",
        marginTop: 1,
    },
})

interface IntroSegment {
    text: string
    isVariable?: boolean
}

function valuesFor(data: ContractPDFProps): Record<string, string> {
    const extra = Object.fromEntries(Object.entries(data.values ?? {}).filter(([, v]) => v?.trim()))
    return {
        ...extra,
        FECHA_HOY: data.currentDate,
        BLANCO: BLANK_LINE,
        ALUMNO: data.fullName || "________________________",
        DNI: data.dni || "__________",
        EDAD: data.edad || "______",
        CUIL: data.cuil || "______________",
        DOMICILIO: data.address || "________________________",
        DEPARTAMENTO: data.departamento || "__________",
        CELULAR: data.celular || "__________",
        FECHA_NACIMIENTO: data.birthDate || "__________",
        EMAIL: data.email || "__________",
        CURSO: data.courseName || "________________________",
    }
}

function introSegments(data: ContractPDFProps, content: ContractContent): IntroSegment[] {
    const values = valuesFor(data)
    return content.intro
        .split(MARKER_SPLIT_RE)
        .filter((token) => token.length > 0)
        .map((token) => {
            const match = MARKER_TOKEN_RE.exec(token)
            if (!match) return { text: token, isVariable: false }
            const key = match[1]
            return { text: values[key] ?? BLANK_LINE, isVariable: true }
        })
}

function IntroParagraph({ data, content }: { data: ContractPDFProps; content: ContractContent }) {
    return (
        <Text style={styles.paragraph}>
            {introSegments(data, content).map((segment, index) =>
                segment.isVariable ? (
                    <Text key={index} style={styles.value}>
                        {segment.text}
                    </Text>
                ) : (
                    <Text key={index}>{segment.text}</Text>
                )
            )}
        </Text>
    )
}

export default function ContractPDFDocument(data: ContractPDFProps) {
    const content = data.content ?? getContractContent(data.kind)
    return (
        <Document
            title={`Contrato de Servicio - ${data.fullName || "Alumno"}`}
            subject="Contrato de Prestación de Servicios Educativos"
            author="Escuela de Capacitación Laboral Obreros del Porvenir"
            creator="Escuela de Capacitación Laboral Obreros del Porvenir"
            producer="Escuela de Capacitación Laboral Obreros del Porvenir"
        >
            <Page size="A4" style={styles.page}>
                <View style={styles.headerRow}>
                    <Image src={LOGO_OBREROS_PORVENIR} style={styles.headerLogoLeft} />
                    <View style={styles.headerCenter}>
                        <Text style={styles.headerSchool}>{content.header[0]}</Text>
                        <Text style={styles.headerAddress}>{content.header[1]}</Text>
                        <Text style={styles.headerTitle}>{content.header[2]}</Text>
                    </View>
                    <Image src={LOGO_SOCORROS_MUTUOS} style={styles.headerLogoRight} />
                </View>

                <IntroParagraph data={data} content={content} />

                <View style={styles.fechaRow}>
                    <Text style={styles.fechaText}>FECHA: {data.currentDate}</Text>
                </View>

                {content.clauses.map((clause, index) => (
                    <View key={index} style={styles.clause}>
                        {clause.heading ? <Text style={styles.clauseHeading}>{clause.heading}</Text> : null}
                        {clause.items?.map((item, itemIndex) => (
                            <Text key={itemIndex} style={styles.clauseItem}>
                                {"\u00A0 \u2022 "}
                                {item}
                            </Text>
                        ))}
                        {clause.body
                            ? clause.body.split("\n").map((line, lineIndex) => (
                                  <Text key={lineIndex} style={styles.clauseBody}>
                                      {line}
                                  </Text>
                              ))
                            : null}
                    </View>
                ))}

                {/* Ocupa el resto de la última hoja: las firmas quedan al pie. */}
                <View style={styles.firmasSpacer} />

                <View style={styles.firmasContainer} wrap={false}>
                    <View style={styles.firmaBox}>
                        <View style={styles.firmaLine} />
                        <Text style={styles.firmaLabel}>Firma del Alumno</Text>
                        <Text style={styles.firmaSub}>Aclaración y DNI</Text>
                    </View>
                    <View style={styles.firmaBox}>
                        <Image src={FIRMA_REPRESENTANTE_LEGAL} style={styles.firmaImage} />
                        <View style={styles.firmaLine} />
                        <Text style={styles.firmaLabel}>Firma Rep. Legal</Text>
                        <Text style={styles.firmaSub}>Ing. Alfio Berardinelli</Text>
                    </View>
                    <View style={styles.firmaBox}>
                        <View style={styles.firmaLine} />
                        <Text style={styles.firmaLabel}>Padre / Tutor</Text>
                        <Text style={styles.firmaSub}>Firma y Aclaración</Text>
                    </View>
                </View>
            </Page>
        </Document>
    )
}