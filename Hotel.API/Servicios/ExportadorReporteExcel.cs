using Hotel.Dominio.EntidadesTipadas;
using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;

namespace Hotel.API.Servicios;

public class ExportadorReporteExcel
{
    private const string HojaNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

    public byte[] Generar(TReportePeriodo reporte, CancellationToken cancellationToken)
    {
        using var memoria = new MemoryStream();
        using (var archivo = new ZipArchive(memoria, ZipArchiveMode.Create, leaveOpen: true))
        {
            EscribirTexto(archivo, "[Content_Types].xml", """
                <?xml version="1.0" ?>
                <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                  <Default Extension="xml" ContentType="application/xml"/>
                  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
                  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
                  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
                </Types>
                """);
            EscribirTexto(archivo, "_rels/.rels", """
                <?xml version="1.0" ?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
                </Relationships>
                """);
            EscribirTexto(archivo, "xl/workbook.xml", """
                <?xml version="1.0" ?>
                <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
                  <sheets>
                    <sheet name="Reporte" sheetId="1" r:id="rId1"/>
                  </sheets>
                </workbook>
                """);
            EscribirTexto(archivo, "xl/_rels/workbook.xml.rels", """
                <?xml version="1.0" ?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
                  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
                </Relationships>
                """);
            EscribirTexto(archivo, "xl/styles.xml", """
                <?xml version="1.0" ?>
                <styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
                  <fonts count="3">
                    <font>
                      <sz val="11"/>
                      <name val="Calibri"/>
                    </font>
                    <font>
                      <b/>
                      <sz val="11"/>
                      <color rgb="FFFFFFFF"/>
                      <name val="Calibri"/>
                    </font>
                    <font>
                      <b/>
                      <sz val="16"/>
                      <color rgb="FF173F39"/>
                      <name val="Calibri"/>
                    </font>
                  </fonts>
                  <fills count="3">
                    <fill>
                      <patternFill patternType="none"/>
                    </fill>
                    <fill>
                      <patternFill patternType="gray125"/>
                    </fill>
                    <fill>
                      <patternFill patternType="solid">
                        <fgColor rgb="FF173F39"/>
                        <bgColor indexed="64"/>
                      </patternFill>
                    </fill>
                  </fills>
                  <borders count="1">
                    <border>
                      <left/>
                      <right/>
                      <top/>
                      <bottom/>
                      <diagonal/>
                    </border>
                  </borders>
                  <cellStyleXfs count="1">
                    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
                  </cellStyleXfs>
                  <cellXfs count="5">
                    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
                    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1">
                      <alignment wrapText="1"/>
                    </xf>
                    <xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
                    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
                    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">
                      <alignment wrapText="1"/>
                    </xf>
                  </cellXfs>
                  <cellStyles count="1">
                    <cellStyle name="Normal" xfId="0" builtinId="0"/>
                  </cellStyles>
                </styleSheet>
                """);
            EscribirHoja(archivo, reporte, cancellationToken);
        }
        return memoria.ToArray();
    }

    private static void EscribirHoja(ZipArchive archivo, TReportePeriodo reporte, CancellationToken cancellationToken)
    {
        using var destino = archivo.CreateEntry("xl/worksheets/sheet1.xml", CompressionLevel.Optimal).Open();
        using var xml = XmlWriter.Create(destino, new XmlWriterSettings { Encoding = new UTF8Encoding(false), CloseOutput = false });
        string ultimaColumna = NombreColumna(reporte.Columnas.Count);
        int ultimaFila = reporte.Filas.Count + 5;
        xml.WriteStartDocument();
        xml.WriteStartElement("worksheet", HojaNs);
        xml.WriteStartElement("sheetViews", HojaNs);
        xml.WriteStartElement("sheetView", HojaNs);
        xml.WriteAttributeString("workbookViewId", "0");
        xml.WriteStartElement("pane", HojaNs);
        xml.WriteAttributeString("ySplit", "5");
        xml.WriteAttributeString("topLeftCell", "A6");
        xml.WriteAttributeString("activePane", "bottomLeft");
        xml.WriteAttributeString("state", "frozen");
        xml.WriteEndElement();
        xml.WriteEndElement();
        xml.WriteEndElement();
        xml.WriteStartElement("cols", HojaNs);
        for (int indice = 1; indice <= reporte.Columnas.Count; indice++)
        {
            xml.WriteStartElement("col", HojaNs);
            xml.WriteAttributeString("min", indice.ToString());
            xml.WriteAttributeString("max", indice.ToString());
            xml.WriteAttributeString("width", "24");
            xml.WriteAttributeString("customWidth", "1");
            xml.WriteEndElement();
        }
        xml.WriteEndElement();
        xml.WriteStartElement("sheetData", HojaNs);
        FilaTexto(xml, 1, reporte.Titulo, 3);
        FilaTexto(xml, 2, $"Del {reporte.Desde:yyyy-MM-dd} al {reporte.Hasta:yyyy-MM-dd} · {reporte.TotalRegistros} filas · Generado {reporte.GeneradoUtc:yyyy-MM-dd HH:mm} UTC", 0);
        FilaTexto(xml, 3, reporte.Descripcion, 4);
        FilaTexto(xml, 4, "Moneda: CRC · Se exportó todo el resultado del filtro, no solamente la página visible.", 0);
        xml.WriteStartElement("row", HojaNs);
        xml.WriteAttributeString("r", "5");
        for (int indice = 0; indice < reporte.Columnas.Count; indice++)
        {
            CeldaTexto(xml, NombreColumna(indice + 1) + "5", reporte.Columnas[indice].Titulo, 1);
        }
        xml.WriteEndElement();
        for (int fila = 0; fila < reporte.Filas.Count; fila++)
        {
            cancellationToken.ThrowIfCancellationRequested();
            int numeroFila = fila + 6;
            xml.WriteStartElement("row", HojaNs);
            xml.WriteAttributeString("r", numeroFila.ToString());
            for (int columna = 0; columna < reporte.Columnas.Count; columna++)
            {
                var definicion = reporte.Columnas[columna];
                string referencia = NombreColumna(columna + 1) + numeroFila;
                if (!reporte.Filas[fila].TryGetValue(definicion.Clave, out var valor) || valor.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
                {
                    CeldaTexto(xml, referencia, string.Empty, 0);
                }
                else if (valor.ValueKind == JsonValueKind.Number && valor.TryGetDecimal(out decimal numero))
                {
                    xml.WriteStartElement("c", HojaNs);
                    xml.WriteAttributeString("r", referencia);
                    xml.WriteAttributeString("s", definicion.Tipo is "moneda" or "numero" ? "2" : "0");
                    xml.WriteElementString("v", HojaNs, numero.ToString(CultureInfo.InvariantCulture));
                    xml.WriteEndElement();
                }
                else
                {
                    // Los textos se escriben como inlineStr: nunca se interpretan como fórmulas.
                    CeldaTexto(xml, referencia, valor.ToString(), 0);
                }
            }
            xml.WriteEndElement();
        }
        xml.WriteEndElement();
        xml.WriteStartElement("autoFilter", HojaNs);
        xml.WriteAttributeString("ref", $"A5:{ultimaColumna}{ultimaFila}");
        xml.WriteEndElement();
        xml.WriteStartElement("mergeCells", HojaNs);
        xml.WriteAttributeString("count", "3");
        foreach (int fila in new[] { 1, 2, 3 })
        {
            xml.WriteStartElement("mergeCell", HojaNs);
            xml.WriteAttributeString("ref", $"A{fila}:{ultimaColumna}{fila}");
            xml.WriteEndElement();
        }
        xml.WriteEndElement();
        xml.WriteEndElement();
        xml.WriteEndDocument();
    }

    private static void FilaTexto(XmlWriter xml, int fila, string texto, int estilo)
    {
        xml.WriteStartElement("row", HojaNs);
        xml.WriteAttributeString("r", fila.ToString());
        if (fila == 3)
        {
            xml.WriteAttributeString("ht", "45");
            xml.WriteAttributeString("customHeight", "1");
        }
        CeldaTexto(xml, "A" + fila, texto, estilo);
        xml.WriteEndElement();
    }
    private static void CeldaTexto(XmlWriter xml, string referencia, string texto, int estilo)
    {
        string limpio = Regex.Replace(texto, @"[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]", string.Empty);
        if (limpio.Length > 32000)
        {
            limpio = limpio[..32000];
        }
        if (limpio.Length > 0 && char.IsHighSurrogate(limpio[^1]))
        {
            limpio = limpio[..^1];
        }
        xml.WriteStartElement("c", HojaNs);
        xml.WriteAttributeString("r", referencia);
        xml.WriteAttributeString("t", "inlineStr");
        xml.WriteAttributeString("s", estilo.ToString());
        xml.WriteStartElement("is", HojaNs);
        xml.WriteStartElement("t", HojaNs);
        xml.WriteAttributeString("xml", "space", "http://www.w3.org/XML/1998/namespace", "preserve");
        xml.WriteString(limpio);
        xml.WriteEndElement();
        xml.WriteEndElement();
        xml.WriteEndElement();
    }
    private static string NombreColumna(int numero)
    {
        string nombre = string.Empty;
        while (numero > 0)
        {
            numero--;
            nombre = (char)('A' + numero % 26) + nombre;
            numero /= 26;
        }
        return nombre;
    }
    private static void EscribirTexto(ZipArchive archivo, string nombre, string contenido)
    {
        using var destino = archivo.CreateEntry(nombre, CompressionLevel.Optimal).Open();
        using var texto = new StreamWriter(destino, new UTF8Encoding(false));
        texto.Write(contenido);
    }
}
