// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Compiled catalog metadata (lw-chg-015). Source of truth on disk:
 * metamodel/catalog-meta.json — catalog-meta.test.ts keeps the two in sync.
 * Example data for the fictional mess.systems workspace; not a specification.
 */

export type CatalogRelationRule = { type: string; direction: 'out' | 'in' | 'both' };
export type CatalogPropertyDef =
  | { aspect: string; values: string[] }
  | { aspect: string; format: string };
export type CatalogTypeMeta = {
  allowedRelations: CatalogRelationRule[];
  properties: { required: string[]; optional: string[] };
  defaultSize: { w: number; h: number };
  example: { type: string; name: string; properties?: Record<string, string> };
};

export const CATALOG_PROPERTIES: Record<string, CatalogPropertyDef> = {
    "cloud.kind": {
      "aspect": "technology",
      "values": [
        "cache",
        "cdn",
        "ci-cd",
        "container-registry",
        "database",
        "dns",
        "internet-gateway",
        "load-balancer",
        "monitoring",
        "nat-gateway",
        "network",
        "object-storage",
        "queue",
        "region",
        "secrets-manager",
        "security-group",
        "subnet",
        "vm",
        "waf",
        "zone"
      ]
    },
    "cloud.tier": {
      "aspect": "technology",
      "values": [
        "public",
        "private",
        "data"
      ]
    },
    "cloud.cidr": {
      "aspect": "technology",
      "format": "cidr"
    }
  };

export const CATALOG_TYPES: Record<string, CatalogTypeMeta> = {
    "BUSINESS_ACTOR": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "BUSINESS_ACTOR",
        "name": "Business Actor example"
      }
    },
    "BUSINESS_ROLE": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "BUSINESS_ROLE",
        "name": "Business Role example"
      }
    },
    "BUSINESS_COLLABORATION": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "BUSINESS_COLLABORATION",
        "name": "Business Collaboration example"
      }
    },
    "BUSINESS_INTERFACE": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "BUSINESS_INTERFACE",
        "name": "Business Interface example"
      }
    },
    "BUSINESS_PROCESS": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "BUSINESS_PROCESS",
        "name": "Business Process example"
      }
    },
    "BUSINESS_FUNCTION": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "BUSINESS_FUNCTION",
        "name": "Business Function example"
      }
    },
    "BUSINESS_INTERACTION": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "BUSINESS_INTERACTION",
        "name": "Business Interaction example"
      }
    },
    "BUSINESS_EVENT": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "BUSINESS_EVENT",
        "name": "Business Event example"
      }
    },
    "BUSINESS_SERVICE": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "BUSINESS_SERVICE",
        "name": "Business Service example"
      }
    },
    "BUSINESS_OBJECT": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "BUSINESS_OBJECT",
        "name": "Business Object example"
      }
    },
    "CONTRACT": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "CONTRACT",
        "name": "Contract example"
      }
    },
    "REPRESENTATION": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "REPRESENTATION",
        "name": "Representation example"
      }
    },
    "PRODUCT": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "PRODUCT",
        "name": "Product example"
      }
    },
    "APPLICATION_COMPONENT": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "APPLICATION_COMPONENT",
        "name": "Application Component example"
      }
    },
    "APPLICATION_COLLABORATION": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "APPLICATION_COLLABORATION",
        "name": "Application Collaboration example"
      }
    },
    "APPLICATION_INTERFACE": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "APPLICATION_INTERFACE",
        "name": "Application Interface example"
      }
    },
    "APPLICATION_FUNCTION": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "APPLICATION_FUNCTION",
        "name": "Application Function example"
      }
    },
    "APPLICATION_INTERACTION": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "APPLICATION_INTERACTION",
        "name": "Application Interaction example"
      }
    },
    "APPLICATION_PROCESS": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "APPLICATION_PROCESS",
        "name": "Application Process example"
      }
    },
    "APPLICATION_EVENT": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "APPLICATION_EVENT",
        "name": "Application Event example"
      }
    },
    "APPLICATION_SERVICE": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "APPLICATION_SERVICE",
        "name": "Application Service example"
      }
    },
    "DATA_OBJECT": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "DATA_OBJECT",
        "name": "Data Object example"
      }
    },
    "NODE": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "NODE",
        "name": "Web server",
        "properties": {
          "cloud.kind": "vm"
        }
      }
    },
    "DEVICE": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "DEVICE",
        "name": "Device example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "SYSTEM_SOFTWARE": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "SYSTEM_SOFTWARE",
        "name": "System Software example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "TECHNOLOGY_COLLABORATION": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "TECHNOLOGY_COLLABORATION",
        "name": "Technology Collaboration example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "TECHNOLOGY_INTERFACE": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "TECHNOLOGY_INTERFACE",
        "name": "Technology Interface example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "PATH": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "PATH",
        "name": "Path example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "COMMUNICATION_NETWORK": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "COMMUNICATION_NETWORK",
        "name": "Communication Network example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "TECHNOLOGY_FUNCTION": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "TECHNOLOGY_FUNCTION",
        "name": "Technology Function example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "TECHNOLOGY_PROCESS": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "TECHNOLOGY_PROCESS",
        "name": "Technology Process example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "TECHNOLOGY_INTERACTION": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "TECHNOLOGY_INTERACTION",
        "name": "Technology Interaction example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "TECHNOLOGY_EVENT": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "TECHNOLOGY_EVENT",
        "name": "Technology Event example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "TECHNOLOGY_SERVICE": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "TECHNOLOGY_SERVICE",
        "name": "Technology Service example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "ARTIFACT": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "ARTIFACT",
        "name": "Artifact example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "EQUIPMENT": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "EQUIPMENT",
        "name": "Equipment example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "FACILITY": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "FACILITY",
        "name": "Facility example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "DISTRIBUTION_NETWORK": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "DISTRIBUTION_NETWORK",
        "name": "Distribution Network example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "MATERIAL": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": [
          "cloud.kind",
          "cloud.tier",
          "cloud.cidr"
        ]
      },
      "defaultSize": {
        "w": 180,
        "h": 80
      },
      "example": {
        "type": "MATERIAL",
        "name": "Material example",
        "properties": {
          "cloud.kind": "network"
        }
      }
    },
    "DOMAIN_AGGREGATE": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 360,
        "h": 220
      },
      "example": {
        "type": "DOMAIN_AGGREGATE",
        "name": "Domain aggregate example"
      }
    },
    "GROUPING": {
      "allowedRelations": [
        {
          "type": "ACCESS",
          "direction": "both"
        },
        {
          "type": "AGGREGATION",
          "direction": "both"
        },
        {
          "type": "ASSIGNMENT",
          "direction": "both"
        },
        {
          "type": "ASSOCIATION",
          "direction": "both"
        },
        {
          "type": "COMPOSITION",
          "direction": "both"
        },
        {
          "type": "FLOW",
          "direction": "both"
        },
        {
          "type": "INFLUENCE",
          "direction": "both"
        },
        {
          "type": "REALIZATION",
          "direction": "both"
        },
        {
          "type": "SERVING",
          "direction": "both"
        },
        {
          "type": "TRIGGERING",
          "direction": "both"
        }
      ],
      "properties": {
        "required": [],
        "optional": []
      },
      "defaultSize": {
        "w": 360,
        "h": 220
      },
      "example": {
        "type": "GROUPING",
        "name": "Grouping example"
      }
    }
  };

/** Property vocabularies with a closed value list. */
export function propertyAllowedValues(key: string): string[] | null {
  const def = CATALOG_PROPERTIES[key];
  return def && 'values' in def ? def.values : null;
}

/** Default node size for a catalog type; undefined for unknown types. */
export function catalogDefaultSize(type: string): { w: number; h: number } | undefined {
  return CATALOG_TYPES[type]?.defaultSize;
}
