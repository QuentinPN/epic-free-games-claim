import {useState} from "react";
import {copyToClipboardBestEffort} from "@/entrypoints/utils/pendingRedemptions.ts";

// Copies a code and names the one just copied for a moment, for its button
// to say "Copied".
export function useCopyCode() {
    const [copiedCode, setCopiedCode] = useState<string | null>(null);

    async function copy(code: string) {
        if (!(await copyToClipboardBestEffort(code))) return;
        setCopiedCode(code);
        setTimeout(() => setCopiedCode((current) => (current === code ? null : current)), 1500);
    }

    return {copiedCode, copy};
}
