-- 作品ごとのエディタの種類。既存の作品はすべて Layerling。
ALTER TABLE "Project" ADD COLUMN "editor" TEXT NOT NULL DEFAULT 'layerling';
