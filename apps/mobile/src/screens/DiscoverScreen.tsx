import React, { useEffect, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import type { MobileApiClient, MobileTitleItem } from "../lib/api-client";

export function DiscoverScreen({ api }: { api: MobileApiClient }) {
  const [titles, setTitles] = useState<MobileTitleItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .getTrendingTitles()
      .then(setTitles)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load catalog"));
  }, [api]);

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Discover Films & Series</Text>
      <Text style={styles.subheading}>Country-aware availability & canonical catalog</Text>
      {error && <Text style={styles.error}>{error}</Text>}
      <FlatList
        data={titles}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.title}>
              {item.canonicalTitle} {item.releaseYear ? `(${item.releaseYear})` : ""}
            </Text>
            <Text style={styles.meta}>
              {item.type} • {item.genres.slice(0, 3).join(", ") || "Cinema"}
            </Text>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>Loading trending catalog...</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  heading: { fontSize: 22, fontWeight: "700", color: "#ffffff" },
  subheading: { fontSize: 13, color: "#94a3b8", marginBottom: 12, marginTop: 4 },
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
  error: { color: "#fda4af", marginBottom: 8 },
  empty: { color: "#64748b", marginTop: 24, textAlign: "center" },
});
