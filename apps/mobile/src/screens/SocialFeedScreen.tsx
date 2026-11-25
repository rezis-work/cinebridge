import React, { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import type { MobileApiClient, MobileFeedPost } from "../lib/api-client";

export function SocialFeedScreen({ api }: { api: MobileApiClient }) {
  const [scope, setScope] = useState<"discovery" | "following">("discovery");
  const [posts, setPosts] = useState<MobileFeedPost[]>([]);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    void api
      .getFeed(scope)
      .then(setPosts)
      .catch(() => setPosts([]));
  }, [api, scope]);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>Community</Text>
        <View style={styles.toggleRow}>
          <Pressable
            style={[styles.tab, scope === "discovery" && styles.tabActive]}
            onPress={() => setScope("discovery")}
          >
            <Text style={styles.tabText}>Discovery</Text>
          </Pressable>
          <Pressable
            style={[styles.tab, scope === "following" && styles.tabActive]}
            onPress={() => setScope("following")}
          >
            <Text style={styles.tabText}>Following</Text>
          </Pressable>
        </View>
      </View>

      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const hidden = item.containsSpoilers && !revealed[item.id];
          return (
            <View style={styles.card}>
              <Text style={styles.author}>
                @{item.author?.username ?? "member"} • {item.kind}
              </Text>
              {hidden ? (
                <Pressable
                  style={styles.spoilerBox}
                  onPress={() => setRevealed((prev) => ({ ...prev, [item.id]: true }))}
                >
                  <Text style={styles.spoilerText}>Tap to reveal spoiler</Text>
                </Pressable>
              ) : (
                <Text style={styles.body}>{item.body}</Text>
              )}
              <Text style={styles.meta}>
                {item.likesCount} likes • {item.commentsCount} comments
              </Text>
            </View>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>No posts in this feed yet.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  heading: { fontSize: 22, fontWeight: "700", color: "#ffffff" },
  toggleRow: { flexDirection: "row", gap: 6 },
  tab: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: "#1e293b" },
  tabActive: { backgroundColor: "#d97706" },
  tabText: { color: "#ffffff", fontSize: 12, fontWeight: "600" },
  card: {
    backgroundColor: "#111521",
    borderColor: "#1e293b",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  author: { fontSize: 12, fontWeight: "600", color: "#fbbf24" },
  body: { fontSize: 14, color: "#e2e8f0", marginTop: 6 },
  spoilerBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 8,
    borderColor: "#f59e0b",
    borderWidth: 1,
  },
  spoilerText: { color: "#fde68a", fontSize: 12, textAlign: "center" },
  meta: { fontSize: 11, color: "#94a3b8", marginTop: 8 },
  empty: { color: "#64748b", marginTop: 24, textAlign: "center" },
});
