import React, { useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import type { ScreeningFormatInput } from "@cinebridge/contracts";
import type { OfflineVisitUploadQueue } from "../lib/offline-upload-queue";

export function CaptureVisitScreen({
  uploadQueue,
  onQueued,
}: {
  uploadQueue: OfflineVisitUploadQueue;
  onQueued: () => void;
}) {
  const [titleId, setTitleId] = useState("");
  const [seat, setSeat] = useState("");
  const [format, setFormat] = useState<ScreeningFormatInput>("IMAX");
  const [redactTicket, setRedactTicket] = useState(true);
  const [ticketBase64, setTicketBase64] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const pickTicketPhoto = async (useCamera: boolean) => {
    const result = useCamera
      ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.8 });

    if (!result.canceled && result.assets[0]?.base64) {
      setTicketBase64(result.assets[0].base64);
      setStatusMessage("Ticket captured locally (EXIF/GPS stripped on server upload).");
    }
  };

  const handleSaveOfflineSafe = async () => {
    if (!titleId.trim()) {
      setStatusMessage("Enter a canonical Title UUID first.");
      return;
    }

    const clientDraftId = `mobile-${Date.now()}`;
    await uploadQueue.enqueueVisitDraft({
      clientDraftId,
      visitPayload: {
        titleId: titleId.trim(),
        visitedAt: new Date().toISOString(),
        format,
        seat: seat.trim() || null,
        visibility: "PRIVATE",
      },
      attachments: ticketBase64
        ? [
            {
              localId: `${clientDraftId}-ticket`,
              payload: {
                kind: "TICKET",
                mimeType: "image/jpeg",
                dataBase64: ticketBase64,
                redactTicket,
                approvedForPublicCover: false,
              },
            },
          ]
        : [],
    });

    const flush = await uploadQueue.flush();
    if (flush.syncedIds.includes(clientDraftId)) {
      setStatusMessage("Cinema visit & ticket synced securely!");
    } else {
      setStatusMessage("Saved to offline queue — will auto-sync when signal returns.");
    }
    setSeat("");
    setTicketBase64(null);
    onQueued();
  };

  const cycleFormat = () => {
    const formats: ScreeningFormatInput[] = ["IMAX", "DOLBY", "TWO_D", "THREE_D", "FOUR_DX"];
    const next = formats[(formats.indexOf(format) + 1) % formats.length] ?? "IMAX";
    setFormat(next);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Capture Cinema Visit</Text>
      <Text style={styles.subheading}>
        Works offline inside theaters. All visits default to PRIVATE.
      </Text>

      <TextInput
        value={titleId}
        onChangeText={setTitleId}
        placeholder="Canonical Title UUID"
        placeholderTextColor="#64748b"
        style={styles.input}
      />

      <Pressable style={styles.input} onPress={cycleFormat}>
        <Text style={styles.label}>Format: {format} (tap to switch)</Text>
      </Pressable>

      <TextInput
        value={seat}
        onChangeText={setSeat}
        placeholder="Seat (e.g. Row F Seat 12)"
        placeholderTextColor="#64748b"
        style={styles.input}
      />

      <View style={styles.row}>
        <Text style={styles.label}>Auto-redact ticket QR/barcode</Text>
        <Switch value={redactTicket} onValueChange={setRedactTicket} />
      </View>

      <View style={styles.buttonRow}>
        <Pressable style={styles.secondaryBtn} onPress={() => void pickTicketPhoto(true)}>
          <Text style={styles.secondaryText}>Camera Ticket</Text>
        </Pressable>
        <Pressable style={styles.secondaryBtn} onPress={() => void pickTicketPhoto(false)}>
          <Text style={styles.secondaryText}>Photo Library</Text>
        </Pressable>
      </View>

      <Pressable style={styles.primaryBtn} onPress={() => void handleSaveOfflineSafe()}>
        <Text style={styles.primaryText}>
          {ticketBase64 ? "Save Visit + Ticket" : "Save Cinema Visit"}
        </Text>
      </Pressable>

      {statusMessage && <Text style={styles.status}>{statusMessage}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  heading: { fontSize: 22, fontWeight: "700", color: "#ffffff" },
  subheading: { fontSize: 13, color: "#94a3b8", marginBottom: 16, marginTop: 4 },
  input: {
    backgroundColor: "#0f172a",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    color: "#ffffff",
    marginBottom: 10,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginVertical: 10,
  },
  label: { color: "#e2e8f0", fontSize: 13 },
  buttonRow: { flexDirection: "row", gap: 10, marginVertical: 10 },
  secondaryBtn: {
    flex: 1,
    borderColor: "#475569",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
  },
  secondaryText: { color: "#e2e8f0", fontWeight: "600", fontSize: 13 },
  primaryBtn: {
    backgroundColor: "#f59e0b",
    borderRadius: 10,
    padding: 14,
    alignItems: "center",
    marginTop: 8,
  },
  primaryText: { color: "#090b10", fontWeight: "700", fontSize: 15 },
  status: { color: "#fcd34d", marginTop: 12, fontSize: 13 },
});
