'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Trophy, TrendingUp, TrendingDown, Clock, CheckCircle, AlertCircle, Zap, Star } from 'lucide-react';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import { cn } from '@/lib/utils';

interface DailyReport {
    date: string;
    score: number;
    summary: string;
    whatWentWell: string[];
    whatWentWrong: string[];
    timeUsage: {
        category: string;
        hours: number;
        percentage: number;
    }[];
    habitPatterns: string[];
    constructiveAdvice: string[];
    questsCompleted: number;
    questsProgress: {
        title: string;
        progress: number;
        status: string;
    }[];
}

interface DailyReportModalProps {
    isOpen: boolean;
    onClose: () => void;
    report: DailyReport;
}

const ScoreAnimation = ({ score }: { score: number }) => {
    const [displayScore, setDisplayScore] = useState(0);
    
    useEffect(() => {
        const interval = setInterval(() => {
            setDisplayScore(prev => {
                const increment = Math.ceil((score - prev) / 10);
                const next = prev + increment;
                if (next >= score) {
                    clearInterval(interval);
                    return score;
                }
                return next;
            });
        }, 50);
        
        return () => clearInterval(interval);
    }, [score]);
    
    const getScoreColor = () => {
        if (score >= 80) return 'text-green-500';
        if (score >= 60) return 'text-yellow-500';
        return 'text-red-500';
    };
    
    const getScoreEmoji = () => {
        if (score >= 90) return '🔥';
        if (score >= 80) return '⭐';
        if (score >= 70) return '✨';
        if (score >= 60) return '👍';
        if (score >= 50) return '💪';
        return '🎯';
    };
    
    return (
        <div className="flex items-center justify-center mb-6">
            <div className="relative">
                <div className="w-32 h-32 rounded-full bg-zinc-800 flex items-center justify-center">
                    <div className="text-center">
                        <div className={cn("text-4xl font-bold transition-colors", getScoreColor())}>
                            {displayScore}
                        </div>
                        <div className="text-sm text-zinc-400">/ 100</div>
                    </div>
                </div>
                <motion.div
                    className="absolute -top-2 -right-2 text-3xl"
                    initial={{ scale: 0, rotate: -180 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ delay: 0.5, type: "spring", stiffness: 200 }}
                >
                    {getScoreEmoji()}
                </motion.div>
            </div>
        </div>
    );
};

const TimeUsageChart = ({ timeUsage }: { timeUsage: DailyReport['timeUsage'] }) => {
    const colors = ['bg-blue-500', 'bg-green-500', 'bg-purple-500', 'bg-yellow-500', 'bg-pink-500'];
    
    return (
        <div className="space-y-3">
            {timeUsage.map((item, index) => (
                <div key={item.category} className="space-y-1">
                    <div className="flex justify-between text-sm">
                        <span className="text-zinc-300">{item.category}</span>
                        <span className="text-zinc-400">{item.hours}h ({item.percentage}%)</span>
                    </div>
                    <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                        <motion.div
                            className={cn("h-full", colors[index % colors.length])}
                            initial={{ width: 0 }}
                            animate={{ width: `${item.percentage}%` }}
                            transition={{ delay: index * 0.1, duration: 0.5 }}
                        />
                    </div>
                </div>
            ))}
        </div>
    );
};

export function DailyReportModal({ isOpen, onClose, report }: DailyReportModalProps) {
    if (!isOpen) return null;
    
    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                {/* Backdrop */}
                <motion.div
                    className="absolute inset-0 bg-black/80"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={onClose}
                />
                
                {/* Modal */}
                <motion.div
                    className="relative bg-zinc-900 border border-zinc-700 rounded-lg max-w-3xl w-full max-h-[90vh] overflow-y-auto"
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.9, opacity: 0 }}
                >
                    {/* Header */}
                    <div className="sticky top-0 bg-zinc-900 border-b border-zinc-700 p-6 flex items-center justify-between">
                        <div>
                            <h2 className="text-2xl font-bold text-white flex items-center gap-2">
                                <Trophy className="h-6 w-6 text-yellow-500" />
                                Daily Report
                            </h2>
                            <p className="text-zinc-400 mt-1">{report.date}</p>
                        </div>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={onClose}
                            className="hover:bg-zinc-800"
                        >
                            <X className="h-5 w-5" />
                        </Button>
                    </div>
                    
                    {/* Content */}
                    <div className="p-6 space-y-6">
                        {/* Score */}
                        <div className="text-center">
                            <ScoreAnimation score={report.score} />
                            <p className="text-zinc-300">{report.summary}</p>
                        </div>
                        
                        {/* Quest Progress */}
                        <div>
                            <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                                <CheckCircle className="h-5 w-5 text-green-500" />
                                Quest Progress ({report.questsCompleted} completed)
                            </h3>
                            <div className="space-y-2">
                                {report.questsProgress.map((quest, index) => (
                                    <motion.div
                                        key={quest.title}
                                        className="bg-zinc-800/50 rounded-lg p-3"
                                        initial={{ x: -20, opacity: 0 }}
                                        animate={{ x: 0, opacity: 1 }}
                                        transition={{ delay: index * 0.05 }}
                                    >
                                        <div className="flex justify-between items-center mb-2">
                                            <span className="text-sm text-zinc-300">{quest.title}</span>
                                            <span className={cn(
                                                "text-xs px-2 py-1 rounded",
                                                quest.status === 'completed' ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-400'
                                            )}>
                                                {quest.progress}%
                                            </span>
                                        </div>
                                        <Progress value={quest.progress} className="h-1.5" />
                                    </motion.div>
                                ))}
                            </div>
                        </div>
                        
                        {/* What Went Well */}
                        <div>
                            <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                                <TrendingUp className="h-5 w-5 text-green-500" />
                                What Went Well
                            </h3>
                            <div className="space-y-2">
                                {report.whatWentWell.map((item, index) => (
                                    <motion.div
                                        key={index}
                                        className="flex items-start gap-2"
                                        initial={{ x: -20, opacity: 0 }}
                                        animate={{ x: 0, opacity: 1 }}
                                        transition={{ delay: index * 0.1 }}
                                    >
                                        <Star className="h-4 w-4 text-green-500 mt-0.5 flex-shrink-0" />
                                        <span className="text-sm text-zinc-300">{item}</span>
                                    </motion.div>
                                ))}
                            </div>
                        </div>
                        
                        {/* What Needs Improvement */}
                        {report.whatWentWrong.length > 0 && (
                            <div>
                                <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                                    <TrendingDown className="h-5 w-5 text-red-500" />
                                    Areas for Improvement
                                </h3>
                                <div className="space-y-2">
                                    {report.whatWentWrong.map((item, index) => (
                                        <motion.div
                                            key={index}
                                            className="flex items-start gap-2"
                                            initial={{ x: -20, opacity: 0 }}
                                            animate={{ x: 0, opacity: 1 }}
                                            transition={{ delay: index * 0.1 }}
                                        >
                                            <AlertCircle className="h-4 w-4 text-red-500 mt-0.5 flex-shrink-0" />
                                            <span className="text-sm text-zinc-300">{item}</span>
                                        </motion.div>
                                    ))}
                                </div>
                            </div>
                        )}
                        
                        {/* Time Usage */}
                        <div>
                            <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                                <Clock className="h-5 w-5 text-blue-500" />
                                Time Usage Breakdown
                            </h3>
                            <TimeUsageChart timeUsage={report.timeUsage} />
                        </div>
                        
                        {/* Habit Patterns */}
                        {report.habitPatterns.length > 0 && (
                            <div>
                                <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                                    <Zap className="h-5 w-5 text-purple-500" />
                                    Habit Patterns
                                </h3>
                                <div className="flex flex-wrap gap-2">
                                    {report.habitPatterns.map((pattern, index) => (
                                        <motion.span
                                            key={index}
                                            className="px-3 py-1 bg-purple-500/20 text-purple-400 rounded-full text-sm"
                                            initial={{ scale: 0 }}
                                            animate={{ scale: 1 }}
                                            transition={{ delay: index * 0.1 }}
                                        >
                                            {pattern}
                                        </motion.span>
                                    ))}
                                </div>
                            </div>
                        )}
                        
                        {/* Constructive Advice */}
                        <div>
                            <h3 className="text-lg font-semibold text-white mb-3">
                                💡 Tomorrow's Focus
                            </h3>
                            <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-4">
                                <div className="space-y-2">
                                    {report.constructiveAdvice.map((advice, index) => (
                                        <motion.p
                                            key={index}
                                            className="text-sm text-zinc-300"
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            transition={{ delay: 0.5 + index * 0.1 }}
                                        >
                                            • {advice}
                                        </motion.p>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}