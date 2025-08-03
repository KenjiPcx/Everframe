"use client";

import React, { useState } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Progress } from './ui/progress';
import { Badge } from './ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Plus, Target, Trophy, Calendar, TrendingUp, X, Edit2, Trash2 } from 'lucide-react';
import { Id } from '@/convex/_generated/dataModel';
import { cn } from '@/lib/utils';

interface Goal {
    _id: Id<"userGoals">;
    title: string;
    description?: string;
    category?: string;
    status: "active" | "completed" | "archived";
    targetDate?: number;
    createdAt: number;
    completedAt?: number;
}

interface Quest {
    _id: Id<"quests">;
    goalId?: Id<"userGoals">;
    title: string;
    description?: string;
    kpi: {
        metric: string;
        targetValue: number;
        currentValue: number;
        unit: string;
    };
    frequency: "daily" | "weekly" | "monthly" | "once";
    status: "not_started" | "in_progress" | "completed" | "failed";
    dueDate?: number;
    lastUpdated: number;
    completedAt?: number;
}

export function GoalsQuestsPanel() {
    const [showAddGoal, setShowAddGoal] = useState(false);
    const [showAddQuest, setShowAddQuest] = useState(false);
    const [selectedGoal, setSelectedGoal] = useState<Id<"userGoals"> | null>(null);
    const [activeTab, setActiveTab] = useState<"goals" | "quests">("goals");

    // Queries
    const goals = useQuery(api.userGoals.list, {});
    const dailyQuests = useQuery(api.quests.getDailyQuests, {});
    const allQuests = useQuery(api.quests.list, {});

    // Mutations
    const createGoal = useMutation(api.userGoals.create);
    const updateGoal = useMutation(api.userGoals.update);
    const deleteGoal = useMutation(api.userGoals.remove);
    const createQuest = useMutation(api.quests.create);
    const updateQuestProgress = useMutation(api.quests.updateProgress);
    const deleteQuest = useMutation(api.quests.remove);

    const activeGoals = goals?.filter(g => g.status === "active") || [];
    const completedGoals = goals?.filter(g => g.status === "completed") || [];

    const handleCreateGoal = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        
        await createGoal({
            title: formData.get("title") as string,
            description: formData.get("description") as string || undefined,
            category: formData.get("category") as string || undefined,
        });
        
        setShowAddGoal(false);
        (e.target as HTMLFormElement).reset();
    };

    const handleCreateQuest = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        
        await createQuest({
            goalId: selectedGoal || undefined,
            title: formData.get("title") as string,
            description: formData.get("description") as string || undefined,
            metric: formData.get("metric") as string,
            targetValue: parseFloat(formData.get("targetValue") as string),
            unit: formData.get("unit") as string,
            frequency: formData.get("frequency") as "daily" | "weekly" | "monthly" | "once",
        });
        
        setShowAddQuest(false);
        (e.target as HTMLFormElement).reset();
    };

    const handleQuestProgress = async (questId: Id<"quests">, addValue: number) => {
        await updateQuestProgress({
            id: questId,
            addToValue: addValue,
            currentValue: 0, // This is required by the mutation but will be ignored when addToValue is provided
        });
    };

    return (
        <div className="h-full flex flex-col bg-zinc-900/50 backdrop-blur-sm">

            {/* Tabs */}
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "goals" | "quests")} className="flex-1 flex flex-col">
                <TabsList className="grid w-full grid-cols-2 bg-zinc-800/50">
                    <TabsTrigger value="goals">Goals</TabsTrigger>
                    <TabsTrigger value="quests">Daily Quests</TabsTrigger>
                </TabsList>

                {/* Goals Tab */}
                <TabsContent value="goals" className="flex-1 overflow-y-auto p-4 space-y-4">
                    {/* Add Goal Button */}
                    {!showAddGoal && (
                        <Button
                            onClick={() => setShowAddGoal(true)}
                            className="w-full bg-blue-600 hover:bg-blue-700"
                        >
                            <Plus className="h-4 w-4 mr-2" />
                            Add Goal
                        </Button>
                    )}

                    {/* Add Goal Form */}
                    {showAddGoal && (
                        <Card className="bg-zinc-800/50 border-zinc-700">
                            <CardHeader className="pb-4">
                                <CardTitle className="text-sm flex justify-between items-center">
                                    New Goal
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => setShowAddGoal(false)}
                                    >
                                        <X className="h-4 w-4" />
                                    </Button>
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <form onSubmit={handleCreateGoal} className="space-y-3">
                                    <Input
                                        name="title"
                                        placeholder="Goal title"
                                        required
                                        className="bg-zinc-900/50 border-zinc-700"
                                    />
                                    <Textarea
                                        name="description"
                                        placeholder="Description (optional)"
                                        className="bg-zinc-900/50 border-zinc-700 min-h-[60px]"
                                    />
                                    <Select name="category">
                                        <SelectTrigger className="bg-zinc-900/50 border-zinc-700">
                                            <SelectValue placeholder="Category (optional)" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="health">Health</SelectItem>
                                            <SelectItem value="productivity">Productivity</SelectItem>
                                            <SelectItem value="learning">Learning</SelectItem>
                                            <SelectItem value="fitness">Fitness</SelectItem>
                                            <SelectItem value="creative">Creative</SelectItem>
                                            <SelectItem value="social">Social</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Button type="submit" className="w-full">
                                        Create Goal
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>
                    )}

                    {/* Active Goals */}
                    <div className="space-y-2">
                        <h3 className="text-sm font-medium text-zinc-400">Active Goals</h3>
                        {activeGoals.map((goal) => (
                            <Card 
                                key={goal._id} 
                                className={cn(
                                    "bg-zinc-800/30 border-zinc-700 cursor-pointer transition-colors",
                                    selectedGoal === goal._id && "border-blue-600"
                                )}
                                onClick={() => setSelectedGoal(goal._id === selectedGoal ? null : goal._id)}
                            >
                                <CardHeader className="p-3">
                                    <div className="flex justify-between items-start">
                                        <div className="flex-1">
                                            <CardTitle className="text-sm">{goal.title}</CardTitle>
                                            {goal.description && (
                                                <CardDescription className="text-xs mt-1">
                                                    {goal.description}
                                                </CardDescription>
                                            )}
                                        </div>
                                        <div className="flex gap-1">
                                            {goal.category && (
                                                <Badge variant="secondary" className="text-xs">
                                                    {goal.category}
                                                </Badge>
                                            )}
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    deleteGoal({ id: goal._id });
                                                }}
                                            >
                                                <Trash2 className="h-3 w-3" />
                                            </Button>
                                        </div>
                                    </div>
                                </CardHeader>
                            </Card>
                        ))}
                    </div>

                    {/* Completed Goals */}
                    {completedGoals.length > 0 && (
                        <div className="space-y-2">
                            <h3 className="text-sm font-medium text-zinc-400">Completed</h3>
                            {completedGoals.map((goal) => (
                                <Card key={goal._id} className="bg-zinc-800/20 border-zinc-700 opacity-60">
                                    <CardHeader className="p-3">
                                        <CardTitle className="text-sm line-through">{goal.title}</CardTitle>
                                    </CardHeader>
                                </Card>
                            ))}
                        </div>
                    )}
                </TabsContent>

                {/* Quests Tab */}
                <TabsContent value="quests" className="flex-1 overflow-y-auto p-4 space-y-4">
                    {/* Add Quest Button */}
                    {!showAddQuest && (
                        <Button
                            onClick={() => setShowAddQuest(true)}
                            className="w-full bg-green-600 hover:bg-green-700"
                        >
                            <Plus className="h-4 w-4 mr-2" />
                            Add Quest
                        </Button>
                    )}

                    {/* Add Quest Form */}
                    {showAddQuest && (
                        <Card className="bg-zinc-800/50 border-zinc-700">
                            <CardHeader className="pb-4">
                                <CardTitle className="text-sm flex justify-between items-center">
                                    New Quest
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => setShowAddQuest(false)}
                                    >
                                        <X className="h-4 w-4" />
                                    </Button>
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <form onSubmit={handleCreateQuest} className="space-y-3">
                                    <Input
                                        name="title"
                                        placeholder="Quest title"
                                        required
                                        className="bg-zinc-900/50 border-zinc-700"
                                    />
                                    <Textarea
                                        name="description"
                                        placeholder="Description (optional)"
                                        className="bg-zinc-900/50 border-zinc-700 min-h-[60px]"
                                    />
                                    <div className="grid grid-cols-2 gap-2">
                                        <Input
                                            name="metric"
                                            placeholder="Metric (e.g., Push-ups)"
                                            required
                                            className="bg-zinc-900/50 border-zinc-700"
                                        />
                                        <Input
                                            name="unit"
                                            placeholder="Unit (e.g., reps)"
                                            required
                                            className="bg-zinc-900/50 border-zinc-700"
                                        />
                                    </div>
                                    <Input
                                        name="targetValue"
                                        type="number"
                                        placeholder="Target value"
                                        required
                                        className="bg-zinc-900/50 border-zinc-700"
                                    />
                                    <Select name="frequency" defaultValue="daily">
                                        <SelectTrigger className="bg-zinc-900/50 border-zinc-700">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="daily">Daily</SelectItem>
                                            <SelectItem value="weekly">Weekly</SelectItem>
                                            <SelectItem value="monthly">Monthly</SelectItem>
                                            <SelectItem value="once">Once</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Button type="submit" className="w-full">
                                        Create Quest
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>
                    )}

                    {/* Daily Quests */}
                    {dailyQuests && dailyQuests.length > 0 ? (
                        <div className="space-y-3">
                            {dailyQuests.map((quest) => {
                                const progress = (quest.kpi.currentValue / quest.kpi.targetValue) * 100;
                                const isCompleted = quest.status === "completed";
                                
                                return (
                                    <Card key={quest._id} className={cn(
                                        "bg-zinc-800/30 border-zinc-700",
                                        isCompleted && "opacity-60"
                                    )}>
                                        <CardHeader className="p-3 pb-2">
                                            <div className="flex justify-between items-start">
                                                <div className="flex-1">
                                                    <CardTitle className="text-sm">{quest.title}</CardTitle>
                                                    <CardDescription className="text-xs mt-1">
                                                        {quest.kpi.metric}: {quest.kpi.currentValue}/{quest.kpi.targetValue} {quest.kpi.unit}
                                                    </CardDescription>
                                                </div>
                                                <Badge 
                                                    variant={isCompleted ? "default" : "secondary"}
                                                    className="text-xs"
                                                >
                                                    {quest.frequency}
                                                </Badge>
                                            </div>
                                        </CardHeader>
                                        <CardContent className="p-3 pt-0 space-y-2">
                                            <Progress value={progress} className="h-2" />
                                            {!isCompleted && (
                                                <div className="flex gap-2">
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={() => handleQuestProgress(quest._id, 1)}
                                                        className="flex-1"
                                                    >
                                                        +1
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={() => handleQuestProgress(quest._id, 5)}
                                                        className="flex-1"
                                                    >
                                                        +5
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={() => handleQuestProgress(quest._id, 10)}
                                                        className="flex-1"
                                                    >
                                                        +10
                                                    </Button>
                                                </div>
                                            )}
                                            {isCompleted && (
                                                <div className="flex items-center justify-center text-green-500">
                                                    <Trophy className="h-4 w-4 mr-1" />
                                                    <span className="text-xs">Completed!</span>
                                                </div>
                                            )}
                                        </CardContent>
                                    </Card>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="text-center text-zinc-500 py-8">
                            <Calendar className="h-8 w-8 mx-auto mb-2 opacity-50" />
                            <p className="text-sm">No quests for today</p>
                            <p className="text-xs mt-1">Create a quest to start tracking</p>
                        </div>
                    )}
                </TabsContent>
            </Tabs>
        </div>
    );
}