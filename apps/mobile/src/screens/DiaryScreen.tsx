import React, { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import type { MobileApiClient, MobileVisitItem } from "../lib/api-client";
import type { OfflineVisitDraft, OfflineVisitUploadQueue } from "../lib/offline-upload-queue";

export function DiaryScreen({
  api,
  uploadQueue,
}: {
  api: MobileApiClient;
  uploadQueue: OfflineVisitUploadQueue;
}) {
  const [visits, setVisits] = useState<MobileVisitItem[]>([]);
  const [drafts, setDrafts] = useState<OfflineVisitDraft[]>([]);

  const load = async () => {
    const [pending, remote] = await Promise.all([
      uploadQueue.listDrafts(),
      api.getMyVisits().catch(() => []),
    ]);
    setDrafts(pending.filter((d) => d.status !== "SYNCED"));
    setVisits(remote);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSyncNow = async () => {
    await uploadQueue.flush();
    await load();
  };

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Cinema Diary</Text>
      <Text style={styles.subheading}>Private by default — tickets & seat memories</Text>

      {drafts.length > 0 && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>
            {drafts.length} offline visit draft(s) waiting to sync
          </Text>
          <Pressable style={styles.syncButton} onPress={() => void handleSyncNow()}>
            <Text style={styles.syncButtonText}>Retry Sync</Text>
          </Pressable>
        </View>
      )}

      <FlatList
        data={visits}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.title}>{item.title?.canonicalTitle ?? "Cinema Visit"}</Text>
            <Text style={styles.meta}>
              {new Date(item.visitedAt).toLocaleDateString()} • {item.cinema?.name ?? "Cinema"} •{" "}
              {item.format ?? "2D"} • {item.visibility}
            </Text>
          </View>
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>
            No synced cinema visits yet. Use the Capture tab to log a ticket!
          </Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  heading: { fontSize: 22, fontWeight: "700", color: "#ffffff" },
  subheading: { fontSize: 13, color: "#94a3b8", marginBottom: 12, marginTop: 4 },
  banner: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#451a03",
    borderColor: "#d97706",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  bannerText: { color: "#fde68a", fontSize: 12, flex: 1 },
  syncButton: {
    backgroundColor: "#f59e0b",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  syncButtonText: { color: "#090b10", fontWeight: "700", fontSize: 12 },
  card: {
    backgroundColor: "#111521",
    borderColor: "#1e293b",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  title: { fontSize: 16, fontWeight: "600", color: "#f8fafc" },
  meta: { fontSize: 12, color: "#94a3b8", marginTop: 4 },
  empty: { color: "#64748b", marginTop: 24, textAlign: "center" },
});
