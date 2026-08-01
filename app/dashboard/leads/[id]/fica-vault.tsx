"use client"

import { useState, useTransition, useRef } from "react"
import { useRouter } from "next/navigation"
import { CheckCircle2, Download, FileText, ShieldCheck, Trash2, Upload } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useToast } from "@/components/ui/use-toast"
import { formatDate } from "@/lib/utils"
import {
  deleteFicaDocument,
  markFicaVerified,
  uploadFicaDocument,
  type UploadFicaInput,
} from "@/lib/compliance/actions"
import type { FicaDocumentType, FicaDocumentStatus } from "@/lib/database.types"

interface FicaDoc {
  id: string
  document_type: FicaDocumentType
  status: FicaDocumentStatus
  file_name: string | null
  file_size_bytes: number | null
  mime_type: string | null
  uploaded_at: string | null
  verified_at: string | null
}

interface FicaVaultProps {
  agencyId: string
  leadId: string
  documents: FicaDoc[]
  currentAgentId: string | null
  onSignedUrl: (docId: string) => Promise<string | null>
}

const docTypeLabel: Record<FicaDocumentType, string> = {
  id_document: "ID document",
  passport: "Passport",
  proof_of_address: "Proof of address",
  payslip: "Payslip",
  bank_statement: "Bank statement",
  ita: "ITA / tax return",
  irp5: "IRP5",
  company_docs: "Company documents",
  other: "Other",
}

const statusColor: Record<FicaDocumentStatus, "secondary" | "warning" | "info" | "success" | "destructive"> = {
  not_required: "secondary",
  requested: "warning",
  received: "info",
  verified: "success",
  rejected: "destructive",
}

function formatBytes(n: number | null) {
  if (!n) return "—"
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

export function FicaVault({ agencyId, leadId, documents, currentAgentId, onSignedUrl }: FicaVaultProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [docType, setDocType] = useState<FicaDocumentType>("id_document")
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    startTransition(async () => {
      const input: UploadFicaInput = {
        agencyId,
        leadId,
        documentType: docType,
        file,
      }
      const result = await uploadFicaDocument(input)
      if (!result.ok) {
        setError(result.error)
      } else {
        if (fileRef.current) fileRef.current.value = ""
        router.refresh()
      }
    })
  }

  function onDelete(docId: string) {
    if (!confirm("Permanently delete this FICA document? This cannot be undone.")) return
    startTransition(async () => {
      const result = await deleteFicaDocument(docId)
      if (!result.ok) setError(result.error)
      else router.refresh()
    })
  }

  function onVerify(docId: string) {
    if (!currentAgentId) {
      setError("Could not identify the current agent for verification.")
      return
    }
    startTransition(async () => {
      const result = await markFicaVerified(docId, currentAgentId)
      if (!result.ok) setError(result.error)
      else router.refresh()
    })
  }

  async function onDownload(docId: string) {
    const url = await onSignedUrl(docId)
    if (url) window.open(url, "_blank", "noopener,noreferrer")
    else setError("Could not generate a download link.")
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          <CardTitle className="text-base">FICA Vault</CardTitle>
        </div>
        <CardDescription>
          Encrypted at rest in Supabase Storage. Only your agency can read these files.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Upload form */}
        <div className="flex flex-col gap-2 rounded-md border border-dashed bg-slate-50 p-4 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Document type</label>
            <Select value={docType} onValueChange={(v) => setDocType(v as FicaDocumentType)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(docTypeLabel) as FicaDocumentType[]).map((t) => (
                  <SelectItem key={t} value={t}>
                    {docTypeLabel[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 space-y-1">
            <label className="text-xs font-medium text-muted-foreground">File (PDF / JPG / PNG, max 20 MB)</label>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              onChange={onUpload}
              disabled={isPending}
              className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-sky-600 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white hover:file:bg-sky-700"
            />
          </div>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        {/* Document list */}
        {documents.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No FICA documents on file yet.
          </p>
        ) : (
          <div className="divide-y rounded-md border">
            {documents.map((d) => (
              <div key={d.id} className="flex items-center gap-3 p-3">
                <FileText className="h-5 w-5 shrink-0 text-slate-500" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {d.file_name ?? "Untitled document"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {docTypeLabel[d.document_type]} • {formatBytes(d.file_size_bytes)} •{" "}
                    uploaded {formatDate(d.uploaded_at)}
                    {d.verified_at ? ` • verified ${formatDate(d.verified_at)}` : ""}
                  </p>
                </div>
                <Badge variant={statusColor[d.status]} className="capitalize">
                  {d.status.replace("_", " ")}
                </Badge>
                <div className="flex shrink-0 items-center gap-1">
                  <Button size="icon" variant="ghost" onClick={() => onDownload(d.id)} title="Download">
                    <Download className="h-4 w-4" />
                  </Button>
                  {d.status !== "verified" && currentAgentId && (
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => onVerify(d.id)}
                      title="Mark verified"
                      disabled={isPending}
                    >
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => onDelete(d.id)}
                    title="Delete"
                    disabled={isPending}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
