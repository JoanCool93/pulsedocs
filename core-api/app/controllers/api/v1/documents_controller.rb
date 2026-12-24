class Api::V1::DocumentsController < ApplicationController
  before_action :set_organization

  def index
    documents = @organization.documents.order(created_at: :desc).select(:id, :title, :status, :created_at)
    render json: documents
  end

  def show
    document = @organization.documents.find(params[:id])
    render json: document.as_json(include: { document_chunks: { only: %i[id chunk_index content] } })
  end

  def create
    document = @organization.documents.new(document_params)

    if document.save
      ProcessDocumentJob.perform_later(document.id)
      render json: document, status: :created
    else
      render json: { errors: document.errors.full_messages }, status: :unprocessable_entity
    end
  end

  def destroy
    document = @organization.documents.find(params[:id])
    document.destroy
    head :no_content
  end

  private

  # Por ahora tomamos la primera organización mientras conectamos el flujo de Auth JWT
  def set_organization
    @organization = Organization.first || Organization.create!(name: "Demo Org", slug: "demo-org")
  end

  def document_params
    params.require(:document).permit(:title, :content)
  end
end
