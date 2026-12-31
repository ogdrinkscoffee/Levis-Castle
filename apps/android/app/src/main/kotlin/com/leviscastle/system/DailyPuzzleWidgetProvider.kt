package com.leviscastle.system

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.leviscastle.R
import com.leviscastle.ui.MainActivity

/** Lightweight home screen widget showing daily puzzle & streak quick-launch. */
class DailyPuzzleWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val streakDays = prefs.getInt(KEY_STREAK_DAYS, 0)
        val rating = prefs.getInt(KEY_PUZZLE_RATING, 1500)

        for (widgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.widget_daily_puzzle)
            views.setTextViewText(R.id.widget_title, "Levi's Castle")
            views.setTextViewText(R.id.widget_streak, "Streak: ${streakDays}d")
            views.setTextViewText(R.id.widget_rating, "Puzzle rating: $rating")

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(QuickResumeTileService.EXTRA_QUICK_ROUTE, "puzzles")
            }
            val pi = PendingIntent.getActivity(
                context,
                widgetId,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.widget_root, pi)
            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }

    companion object {
        const val PREFS_NAME = "levis_castle_widget_prefs"
        const val KEY_STREAK_DAYS = "streak_days"
        const val KEY_PUZZLE_RATING = "puzzle_rating"
    }
}
