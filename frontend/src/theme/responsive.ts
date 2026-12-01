import { useWindowDimensions, ViewStyle } from 'react-native';

export const MAX_CONTENT_WIDTH = 1120;
export const MAX_FORM_WIDTH = 480;

export interface ResponsiveInfo {
  width: number;
  height: number;
  contentWidth: number;
  isLandscape: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isSmallPhone: boolean;
  columns: number;
  gridColumns: number;
  horizontalPadding: number;
  maxContentWidth: number;
  formMaxWidth: number;
  pageContainerStyle: ViewStyle;
}

export function useResponsive(): ResponsiveInfo {
  const { width: rawWidth, height: rawHeight } = useWindowDimensions();
  const width = rawWidth || 390;
  const height = rawHeight || 844;

  const isLandscape = width > height;
  const isTablet = width >= 768;
  const isDesktop = width >= 1024;
  const isSmallPhone = width < 380;

  const horizontalPadding = isDesktop ? 32 : isTablet ? 24 : 16;
  const contentWidth = Math.min(width, MAX_CONTENT_WIDTH);

  let columns = 1;
  if (isDesktop) {
    columns = 3;
  } else if (isTablet || isLandscape) {
    columns = 2;
  }

  const gridColumns = isDesktop ? 3 : 2;

  return {
    width,
    height,
    contentWidth,
    isLandscape,
    isTablet,
    isDesktop,
    isSmallPhone,
    columns,
    gridColumns,
    horizontalPadding,
    maxContentWidth: MAX_CONTENT_WIDTH,
    formMaxWidth: MAX_FORM_WIDTH,
    pageContainerStyle: {
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
  };
}

export default useResponsive;

