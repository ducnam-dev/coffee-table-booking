import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { BentoCard } from '../../components/BentoCard';
import { Badge } from '../../components/Badge';
import { SectionHeader } from '../../components/SectionHeader';
import { TrackingModel } from '../../models/TrackingModel';

interface AdminUserTrackingViewProps {
  navigation: any;
}

interface ProductStat {
  menuItemId: number;
  name: string;
  count: number;
}

interface AnalyticsData {
  mostFavorited: ProductStat[];
  mostViewed: ProductStat[];
  mostOrdered: ProductStat[];
  totalEvents: number;
}

export const AdminUserTrackingView: React.FC<AdminUserTrackingViewProps> = ({
  navigation,
}) => {
  const responsive = useResponsive();
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadAnalytics();
  }, []);

  const loadAnalytics = async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    try {
      const data = await TrackingModel.getProductAnalytics();
      setAnalytics(data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const renderStatList = (
    items: ProductStat[],
    icon: keyof typeof Ionicons.glyphMap,
    iconColor: string
  ) => (
    <View style={styles.statList}>
      {items.map((item, idx) => {
        const idKey = item.menuItemId || (item as any).id || idx;
        return (
          <View key={`${idKey}-${idx}`} style={styles.statRow}>
            <View style={styles.statRank}>
              <Text style={styles.statRankText}>#{idx + 1}</Text>
            </View>
            <Ionicons name={icon} size={18} color={iconColor} style={styles.statIcon} />
            <View style={styles.statInfo}>
              <Text style={styles.statName}>
                {item.name}
              </Text>
            </View>
            <Badge
              label={`${item.count}`}
              variant={idx === 0 ? 'amber' : 'neutral'}
            />
          </View>
        );
      })}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.headerOuter}>
        <View style={[styles.header, { paddingHorizontal: responsive.horizontalPadding }, responsive.pageContainerStyle]}>
          <AnimatedScaleButton
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityLabel="Quay lại"
          >
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </AnimatedScaleButton>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle} accessibilityRole="header">Tracking Sản Phẩm</Text>
            <Text style={styles.headerSubtitle}>Thống kê lượt xem, đặt và yêu thích</Text>
          </View>
          <AnimatedScaleButton
            onPress={() => loadAnalytics(true)}
            style={styles.refreshBtn}
            accessibilityLabel="Làm mới số liệu thống kê"
          >
            <Ionicons name="refresh" size={20} color={colors.textPrimary} />
          </AnimatedScaleButton>
        </View>
      </View>

      {loading && !analytics ? (
        <ActivityIndicator style={styles.loader} color={colors.primary} size="large" />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingHorizontal: responsive.horizontalPadding },
            responsive.pageContainerStyle,
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => loadAnalytics(true)} colors={[colors.primary]} />
          }
        >
          {/* Total Events Summary */}
          <BentoCard variant="dark" padding="lg" style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryIconWrap}>
                <Ionicons name="pulse" size={24} color={colors.accentHighlight} />
              </View>
              <View style={styles.summaryContent}>
                <Text style={styles.summaryLabel}>Tổng sự kiện tracking</Text>
                <Text style={styles.summaryValue}>
                  {(analytics?.totalEvents || 0).toLocaleString('vi-VN')}
                </Text>
                <Text style={styles.summarySub}>
                  Bao gồm lượt xem, order và yêu thích
                </Text>
              </View>
            </View>
          </BentoCard>

          {/* Top Favorited Products */}
          <View style={styles.sectionWrap}>
            <SectionHeader
              title="Sản Phẩm Yêu Thích Nhất"
              subtitle="Được thêm vào yêu thích nhiều nhất"
            />
            <BentoCard variant="amber" padding="md">
              {analytics?.mostFavorited && analytics.mostFavorited.length > 0 ? (
                renderStatList(analytics.mostFavorited, 'heart', colors.danger)
              ) : (
                <Text style={styles.noData}>Chưa có dữ liệu</Text>
              )}
            </BentoCard>
          </View>

          {/* Top Viewed Products */}
          <View style={styles.sectionWrap}>
            <SectionHeader
              title="Sản Phẩm Xem Nhiều Nhất"
              subtitle="Lượt xem chi tiết sản phẩm"
            />
            <BentoCard variant="elevated" padding="md">
              {analytics?.mostViewed && analytics.mostViewed.length > 0 ? (
                renderStatList(analytics.mostViewed, 'eye', colors.info)
              ) : (
                <Text style={styles.noData}>Chưa có dữ liệu</Text>
              )}
            </BentoCard>
          </View>

          {/* Top Ordered Products */}
          <View style={styles.sectionWrap}>
            <SectionHeader
              title="Sản Phẩm Order Nhiều Nhất"
              subtitle="Được đặt hàng nhiều nhất"
            />
            <BentoCard variant="elevated" padding="md">
              {analytics?.mostOrdered && analytics.mostOrdered.length > 0 ? (
                renderStatList(analytics.mostOrdered, 'cart', colors.success)
              ) : (
                <Text style={styles.noData}>Chưa có dữ liệu</Text>
              )}
            </BentoCard>
          </View>

          {/* Quick Metrics Row */}
          <View style={styles.sectionWrap}>
            <SectionHeader title="Tổng Quan Nhanh" />
            <View style={styles.quickMetricRow}>
              <BentoCard variant="dark" padding="md" style={styles.quickMetricCard}>
                <Ionicons name="heart" size={22} color={colors.accentHighlight} />
                <Text style={styles.quickMetricValue}>
                  {analytics?.mostFavorited?.reduce((s, i) => s + i.count, 0) || 0}
                </Text>
                <Text style={styles.quickMetricLabel}>Tổng Yêu Thích</Text>
              </BentoCard>

              <BentoCard variant="amber" padding="md" style={styles.quickMetricCard}>
                <Ionicons name="eye" size={22} color={colors.primaryDark} />
                <Text style={styles.quickMetricValueDark}>
                  {analytics?.mostViewed?.reduce((s, i) => s + i.count, 0) || 0}
                </Text>
                <Text style={styles.quickMetricLabelDark}>Tổng Lượt Xem</Text>
              </BentoCard>

              <BentoCard variant="elevated" padding="md" style={styles.quickMetricCard}>
                <Ionicons name="cart" size={22} color={colors.success} />
                <Text style={styles.quickMetricValueDark}>
                  {analytics?.mostOrdered?.reduce((s, i) => s + i.count, 0) || 0}
                </Text>
                <Text style={styles.quickMetricLabelDark}>Tổng Order</Text>
              </BentoCard>
            </View>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerOuter: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
  },
  headerTitle: {
    ...typography.h2,
  },
  headerSubtitle: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  refreshBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loader: {
    marginTop: spacing.xxxl,
  },
  scroll: {
    paddingVertical: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  summaryCard: {
    marginBottom: spacing.xl,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  summaryIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceInverseTranslucent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryContent: {
    flex: 1,
  },
  summaryLabel: {
    ...typography.caption,
    color: colors.textInverseMuted,
    fontWeight: '600',
  },
  summaryValue: {
    ...typography.display,
    color: colors.textInverse,
    marginTop: 2,
  },
  summarySub: {
    ...typography.caption,
    color: colors.textInverseMuted,
    marginTop: 2,
  },
  sectionWrap: {
    marginBottom: spacing.xl,
  },
  statList: {
    gap: spacing.xs,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  statRank: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  statRankText: {
    ...typography.caption,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  statIcon: {
    marginRight: spacing.sm,
  },
  statInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  statName: {
    ...typography.bodyLarge,
    fontWeight: '600',
  },
  noData: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
  quickMetricRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  quickMetricCard: {
    flex: 1,
    minWidth: 100,
    alignItems: 'center',
    borderRadius: radius.lg,
  },
  quickMetricValue: {
    ...typography.h1,
    color: colors.textInverse,
    marginTop: spacing.xs,
  },
  quickMetricValueDark: {
    ...typography.h1,
    color: colors.textPrimary,
    marginTop: spacing.xs,
  },
  quickMetricLabel: {
    ...typography.caption,
    color: colors.textInverseMuted,
    marginTop: 2,
    textAlign: 'center',
  },
  quickMetricLabelDark: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
    textAlign: 'center',
  },
});

export default AdminUserTrackingView;
