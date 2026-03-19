"use client";

import { useState, useRef, useCallback } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { FilePreview } from "./file-preview";
import {
  Plus,
  Send,
  Paperclip,
  Globe,
  Clock,
  Loader2,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface PendingFile {
  id: string;
  name: string;
  type: string;
  mimeType: string;
  size: number;
  file: File;
  preview?: string;
}

function detectFileType(filename: string, mimeType: string): string {
  const ext = filename.toLowerCase().split(".").pop() || "";
  if (ext === "pdf" || mimeType === "application/pdf") return "pdf";
  if (
    ext === "docx" ||
    ext === "doc" ||
    mimeType.includes("wordprocessingml") ||
    mimeType === "application/msword"
  )
    return "docx";
  if (mimeType.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp"].includes(ext))
    return "image";
  if (mimeType.startsWith("video/") || ["mp4", "webm", "avi", "mov"].includes(ext))
    return "video";
  return "unknown";
}

interface ChatInputProps {
  onSend: (message: string, files: File[]) => void;
  isLoading: boolean;
}

export function ChatInput({ onSend, isLoading }: ChatInputProps) {
  const [message, setMessage] = useState("");
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messageRef = useRef(message);
  messageRef.current = message;

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    const newFiles: PendingFile[] = selectedFiles.map((file) => {
      const fileType = detectFileType(file.name, file.type);
      const pendingFile: PendingFile = {
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        name: file.name,
        type: fileType,
        mimeType: file.type,
        size: file.size,
        file,
      };

      // Create preview for images
      if (fileType === "image") {
        pendingFile.preview = URL.createObjectURL(file);
      }

      return pendingFile;
    });

    setPendingFiles((prev) => [...prev, ...newFiles]);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const removeFile = useCallback((id: string) => {
    setPendingFiles((prev) => {
      const file = prev.find((f) => f.id === id);
      if (file?.preview) {
        URL.revokeObjectURL(file.preview);
      }
      return prev.filter((f) => f.id !== id);
    });
  }, []);

  const handleSend = useCallback(() => {
    // Read directly from the ref to avoid stale closure issues,
    // and also check the DOM textarea value as a fallback
    let currentMessage = messageRef.current;
    if (!currentMessage.trim() && textareaRef.current) {
      currentMessage = textareaRef.current.value;
    }

    if ((!currentMessage.trim() && pendingFiles.length === 0) || isLoading) return;

    const files = pendingFiles.map((pf) => pf.file);
    onSend(currentMessage, files);
    setMessage("");
    if (textareaRef.current) {
      textareaRef.current.value = "";
    }
    // Clean up previews
    pendingFiles.forEach((pf) => {
      if (pf.preview) URL.revokeObjectURL(pf.preview);
    });
    setPendingFiles([]);
  }, [pendingFiles, isLoading, onSend]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="border-t bg-background px-4 py-3">
      {/* File Previews */}
      {pendingFiles.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {pendingFiles.map((file) => (
            <FilePreview
              key={file.id}
              file={file}
              onRemove={removeFile}
            />
          ))}
        </div>
      )}

      {/* Input Area */}
      <div className="relative flex items-end gap-2">
        <div className="flex-1 relative">
          <Textarea
            ref={textareaRef}
            placeholder="Ask anything"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            className="min-h-[44px] max-h-32 resize-none rounded-xl border-muted bg-muted/50 pr-12 text-sm focus-visible:ring-1"
            rows={1}
            disabled={isLoading}
          />
        </div>
        <Button
          type="button"
          size="icon"
          onClick={handleSend}
          disabled={isLoading}
          className="h-10 w-10 rounded-xl shrink-0"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </Button>
      </div>

      {/* Action Bar */}
      <div className="mt-2 flex items-center gap-1">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.gif,.webp,.mp4,.webm,.avi,.mov"
          className="hidden"
          onChange={handleFileSelect}
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Attach files</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
            >
              <Paperclip className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Upload documents</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              disabled
            >
              <Globe className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Web search</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              disabled
            >
              <Clock className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>History</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}
