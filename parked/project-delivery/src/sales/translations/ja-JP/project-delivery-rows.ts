// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * PARKED (hotcrm#3214) — not built, not linted, not type-checked.
 *
 * The Project Delivery rows cut verbatim out of `appSurface` in
 * `src/sales/translations/ja-JP/app.ts`: paste each back under the key
 * named above it. See `parked/project-delivery/README.md`.
 */
export const ParkedProjectDeliveryRows = {
  // → appSurface.apps
  apps: {
    crm_psa: {
      // The ids this package contributes into the Project Delivery app (#2316).
      navigation: {
        nav_account: { label: '取引先' },
        nav_opportunity: { label: '商談' },
        nav_contract: { label: '契約' },
        nav_my_tasks: { label: '私のタスク' },
      },
    },
  },
  // → appSurface.positions
  positions: {
    crm_project_director: {
      label: 'プロジェクトディレクター',
      description: 'プロジェクト納品を統括します。プロジェクトを運営し、すべてのプロジェクト、タイムシート、経費とそのコスト・粗利を閲覧します。',
    },
    crm_pmo: {
      label: 'PMO',
      description: 'プロジェクトマネジメントオフィス。すべてのプロジェクトのコストと粗利を閲覧し、単価表を管理し、プロジェクトを運営します。',
    },
    crm_project_manager: {
      label: 'プロジェクトマネージャー',
      description: 'プロジェクトを立ち上げて運営し、単価表に沿って要員をアサインし、チームのタイムシートと経費を承認します。',
    },
    crm_project_member: {
      label: 'プロジェクトメンバー',
      description: 'プロジェクトにアサインされたコンサルタント。担当プロジェクトの工数と経費を登録します。',
    },
  },
  // → appSurface.permissions
  permissions: {
    project_manager: {
      label: 'プロジェクトマネージャー',
      description: 'デリバリー。プロジェクトを立ち上げて運営し、単価表に沿ってアサインし、工数と経費を登録し、すべての取引先・商談・契約を閲覧します。',
    },
    project_member: {
      label: 'プロジェクトメンバー',
      description: 'デリバリー。担当プロジェクトを閲覧し、自分のタイムシートと経費を登録します。コスト単価は表示されません。',
    },
  },
};
