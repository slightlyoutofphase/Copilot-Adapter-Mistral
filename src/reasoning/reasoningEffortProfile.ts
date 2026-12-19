import type { ModelConfigurationProperty } from '../_future_/modelConfiguration/modelConfigurationProperty.js';
import type { MistralModel } from '../types.js';

export type ReasoningEffortLevel = `none` | `minimal` | `low` | `medium` | `high` | `xhigh` | `max`;

export interface ReasoningEffortProfile {
    readonly levels: readonly ReasoningEffortLevel[];
    readonly defaultLevel: ReasoningEffortLevel;
}

const VALID_EFFORT_LEVELS = new Set<string>( [
    `none`,
    `minimal`,
    `low`,
    `medium`,
    `high`,
    `xhigh`,
    `max`,
] );

const LARGE_4_AND_MISTRAL_5_PROFILE: ReasoningEffortProfile = {
    levels: [ `low`, `medium`, `high` ],
    defaultLevel: `high`,
};

const SMALL_4_AND_MEDIUM_3_5_PROFILE: ReasoningEffortProfile = {
    levels: [ `none`, `high` ],
    defaultLevel: `high`,
};

const GLM_5_3_PROFILE: ReasoningEffortProfile = {
    levels: [ `low`, `high`, `max` ],
    defaultLevel: `high`,
};

const REASONING_LEVEL_LABELS: Record<string, string> = {
    none: `Off`,
    minimal: `Minimal`,
    low: `Low`,
    medium: `Medium`,
    high: `High`,
    xhigh: `Extra High`,
    max: `Max`,
};

const REASONING_LEVEL_DESCRIPTIONS: Record<string, string> = {
    none: `Disable reasoning traces for faster, lower-token responses.`,
    minimal: `Use minimal reasoning compute.`,
    low: `Minimize reasoning compute for simpler tasks.`,
    medium: `Balance reasoning quality with token usage and latency.`,
    high: `Use high reasoning compute for complex tasks (recommended).`,
    xhigh: `Use extra-high reasoning compute for difficult tasks.`,
    max: `Use maximum reasoning compute.`,
};

function matchesPrefix ( identifier: string, prefix: string ): boolean {
    return identifier === prefix || identifier.startsWith( `${ prefix }-` );
}

function resolveProfileForIdentifier ( rawIdentifier: string ): ReasoningEffortProfile | undefined {
    const id = rawIdentifier.trim().toLowerCase().replace( /^mistral\//, `` );
    if (
        matchesPrefix( id, `mistral-large-4` ) ||
        matchesPrefix( id, `mistral-5-nano` ) ||
        matchesPrefix( id, `mistral-5-0-nano` ) ||
        matchesPrefix( id, `mistral-5-flash` ) ||
        matchesPrefix( id, `mistral-5-0-flash` )
    ) {
        return LARGE_4_AND_MISTRAL_5_PROFILE;
    }
    if (
        matchesPrefix( id, `mistral-small-2603` ) ||
        matchesPrefix( id, `mistral-small-4` ) ||
        matchesPrefix( id, `mistral-medium-3-5` )
    ) {
        return SMALL_4_AND_MEDIUM_3_5_PROFILE;
    }
    if ( matchesPrefix( id, `zai-glm-5-3` ) ) {
        return GLM_5_3_PROFILE;
    }
    return undefined;
}

function normalizeEffortValue ( raw: string ): ReasoningEffortLevel | undefined {
    const normalized = raw.trim().toLowerCase();
    const mapped = normalized === `off` ? `none` : normalized;
    return VALID_EFFORT_LEVELS.has( mapped ) ? mapped as ReasoningEffortLevel : undefined;
}

export function ResolveReasoningEffortProfile (
    modelId: string,
    aliases?: readonly string[],
    apiDeclaredLevels?: readonly unknown[],
): ReasoningEffortProfile | undefined {
    const direct = resolveProfileForIdentifier( modelId );
    if ( direct ) {
        return direct;
    }
    for ( const alias of aliases ?? [] ) {
        const fromAlias = resolveProfileForIdentifier( alias );
        if ( fromAlias ) {
            return fromAlias;
        }
    }
    if ( Array.isArray( apiDeclaredLevels ) && apiDeclaredLevels.length > 0 ) {
        const levels: ReasoningEffortLevel[] = [];
        for ( const entry of apiDeclaredLevels ) {
            if ( typeof entry !== `string` ) {
                continue;
            }
            const normalized = normalizeEffortValue( entry );
            if ( normalized && !levels.includes( normalized ) ) {
                levels.push( normalized );
            }
        }
        if ( levels.length > 0 ) {
            return {
                levels,
                defaultLevel: levels.includes( `high` ) ? `high` : levels[ 0 ],
            };
        }
    }
    return undefined;
}

export function BuildReasoningEffortSchema ( model: MistralModel ): ModelConfigurationProperty | undefined {
    const levels = model.reasoningEffortLevels;
    if ( !levels || levels.length === 0 ) {
        return undefined;
    }
    const defaultLevel = model.defaultReasoningEffort && levels.includes( model.defaultReasoningEffort )
        ? model.defaultReasoningEffort
        : levels[ 0 ];
    return {
        type: `string`,
        title: `Thinking Effort`,
        description: `Controls how much reasoning compute the model spends before answering.`,
        enum: [ ...levels ],
        enumItemLabels: levels.map( level => {
            return REASONING_LEVEL_LABELS[ level ] ?? level;
        } ),
        enumDescriptions: levels.map( level => {
            return REASONING_LEVEL_DESCRIPTIONS[ level ] ?? `Use ${ level } reasoning effort.`;
        } ),
        default: defaultLevel,
        group: `reasoning`,
    };
}

export function ResolveReasoningEffortForRequest (
    requested: string | undefined,
    model: Pick<MistralModel, `supportsReasoning` | `reasoningEffortLevels`>,
): string | undefined {
    if ( !model.supportsReasoning || !requested ) {
        return undefined;
    }
    const normalized = normalizeEffortValue( requested );
    if ( !normalized ) {
        return undefined;
    }
    if ( model.reasoningEffortLevels && model.reasoningEffortLevels.length > 0 ) {
        return model.reasoningEffortLevels.includes( normalized ) ? normalized : undefined;
    }
    return normalized;
}
